package service

import (
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"
	"time"

	"portsim/api/internal/analytics"
	"portsim/api/internal/composition"
	"portsim/api/internal/model"
)

// CompositionResolver runs the ordered provider pipeline for an instrument.
type CompositionResolver interface {
	Resolve(ctx context.Context, req composition.Request) (composition.Resolution, error)
}

// ImportCompositionCSV imports ETF exposure rows. CSV columns:
// dimension,label,weight_percent[,isin] where dimension is country|sector|company.
func (s *Service) ImportCompositionCSV(ctx context.Context, instrumentID, asOfDate, csvText string) (*model.ETFSnapshot, error) {
	in, err := s.Store.GetInstrument(ctx, instrumentID)
	if err != nil {
		return nil, err
	}
	if in.Kind != "etf" {
		return nil, bad("composition can only be imported for ETFs")
	}
	asOfDate, err = normaliseCompositionDate(asOfDate)
	if err != nil {
		return nil, err
	}
	holdings, exposures, err := parseCompositionCSV(csvText)
	if err != nil {
		return nil, err
	}
	snapshot := buildCompositionSnapshot(instrumentID, asOfDate, holdings, exposures)
	id, err := s.Store.SaveSnapshot(ctx, snapshot)
	if err != nil {
		return nil, err
	}
	snapshot.ID = id
	return &snapshot, nil
}

func normaliseCompositionDate(asOfDate string) (string, error) {
	if strings.TrimSpace(asOfDate) == "" {
		return time.Now().UTC().Format(analytics.DateLayout), nil
	}
	if _, err := time.Parse(analytics.DateLayout, asOfDate); err != nil {
		return "", bad("asOfDate must be YYYY-MM-DD")
	}
	return asOfDate, nil
}

// parseCompositionCSV turns the user-facing dimension rows into holdings
// (company rows) and country/sector exposure rows. Blank lines and lines
// starting with # are ignored; a first-row header is optional.
func parseCompositionCSV(csvText string) ([]model.ETFHolding, []model.ETFExposureValue, error) {
	reader := csv.NewReader(strings.NewReader(csvText))
	reader.FieldsPerRecord = -1
	reader.TrimLeadingSpace = true
	holdings := make([]model.ETFHolding, 0)
	exposures := make([]model.ETFExposureValue, 0)
	seenExposure := map[string]bool{}
	rank := 0
	lineNo := 0
	for {
		record, err := reader.Read()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, nil, bad("invalid CSV: %v", err)
		}
		lineNo++
		if isIgnoredCSVLine(record) {
			continue
		}
		dim := strings.ToLower(strings.TrimSpace(record[0]))
		if lineNo == 1 && (dim == "dimension" || dim == "type") {
			continue
		}
		if len(record) < 3 {
			return nil, nil, bad("line %d: expected dimension,label,weight", lineNo)
		}
		dim = normaliseExposureDimension(dim)
		label := strings.TrimSpace(record[1])
		if label == "" {
			return nil, nil, bad("line %d: label is required", lineNo)
		}
		weight, err := parseCSVWeight(record[2], lineNo)
		if err != nil {
			return nil, nil, err
		}
		switch dim {
		case "company":
			rank++
			isin := ""
			if len(record) >= 4 {
				isin = strings.ToUpper(strings.TrimSpace(record[3]))
			}
			holdings = append(holdings, model.ETFHolding{Name: label, ISIN: isin, Weight: weight, Rank: rank})
		case "country", "sector":
			key := dim + "|" + strings.ToLower(label)
			if seenExposure[key] {
				return nil, nil, bad("line %d: duplicate %s label %q", lineNo, dim, label)
			}
			seenExposure[key] = true
			exposures = append(exposures, model.ETFExposureValue{Dimension: dim, Label: label, Weight: weight})
		default:
			return nil, nil, bad("line %d: dimension must be country, sector or company", lineNo)
		}
	}
	if len(holdings) == 0 && len(exposures) == 0 {
		return nil, nil, bad("the CSV contained no exposure rows")
	}
	return holdings, exposures, nil
}

func isIgnoredCSVLine(record []string) bool {
	if len(record) == 0 {
		return true
	}
	first := strings.TrimSpace(record[0])
	return first == "" || strings.HasPrefix(first, "#")
}

func normaliseExposureDimension(dim string) string {
	switch dim {
	case "countries":
		return "country"
	case "sectors":
		return "sector"
	case "holdings", "holding", "companies":
		return "company"
	default:
		return dim
	}
}

func parseCSVWeight(raw string, lineNo int) (float64, error) {
	weightText := strings.TrimSpace(raw)
	weightText = strings.TrimSuffix(weightText, "%")
	weightText = strings.ReplaceAll(weightText, ",", ".")
	weight, err := strconv.ParseFloat(strings.TrimSpace(weightText), 64)
	if err != nil {
		return 0, bad("line %d: weight %q is not a number", lineNo, raw)
	}
	weight /= 100
	if weight <= 0 || weight > 1.0001 {
		return 0, bad("line %d: weight must be between 0 and 100 percent", lineNo)
	}
	return weight, nil
}

// refreshComposition resolves composition through the provider pipeline
// (issuer full holdings first, justETF last), validates it, and stores the
// best snapshot. A failed or rejected provider answer never touches the last
// good snapshot; returned warnings say what is still in use and whether the
// stored composition is only partial.
func (s *Service) refreshComposition(ctx context.Context, in *model.Instrument) []string {
	if in.ISIN == "" {
		return []string{fmt.Sprintf("%s has no ISIN and no matching justETF fund was found by ticker (US-domiciled funds are not covered by justETF). Use Edit on the Data page to add an ISIN manually, or import a composition CSV.", in.Symbol)}
	}
	if s.Composition == nil {
		return []string{fmt.Sprintf("Composition resolver is not configured for %s (%s); %s.", in.Symbol, in.ISIN, s.retainedSnapshotClause(ctx, in.ID))}
	}
	res, err := s.Composition.Resolve(ctx, composition.Request{Instrument: *in})
	if err != nil {
		return []string{fmt.Sprintf("Composition refresh failed for %s (%s): %v; %s.", in.Symbol, in.ISIN, err, s.retainedSnapshotClause(ctx, in.ID))}
	}
	snapshot := res.Snapshot
	snapshot.InstrumentID = in.ID
	if existing, err := s.Store.GetLatestSnapshot(ctx, in.ID); err == nil && shouldKeepExistingSnapshot(existing, &snapshot) {
		return []string{fmt.Sprintf("%s returned an older or less complete composition snapshot for %s (%s) as of %s; keeping snapshot from %s.", snapshot.Source, in.Symbol, in.ISIN, snapshot.AsOfDate, existing.AsOfDate)}
	}
	if _, err := s.Store.SaveSnapshot(ctx, snapshot); err != nil {
		return []string{fmt.Sprintf("Could not save ETF composition for %s: %v; %s.", in.Symbol, err, s.retainedSnapshotClause(ctx, in.ID))}
	}
	if !res.Satisfied {
		return []string{fmt.Sprintf(
			"Stored partial composition for %s (%s) from %s: country %.0f%%, sector %.0f%%, company %.0f%% coverage; no full issuer holdings file was available.",
			in.Symbol, in.ISIN, snapshot.Source,
			res.Assessment.CountryCoverage*100, res.Assessment.SectorCoverage*100, res.Assessment.CompanyCoverage*100,
		)}
	}
	return nil
}

// shouldKeepExistingSnapshot prevents an older or less complete snapshot from
// replacing a better stored one: a full issuer file always beats a partial
// justETF snapshot; within the same completeness the newer as-of date wins.
func shouldKeepExistingSnapshot(existing, incoming *model.ETFSnapshot) bool {
	if existing == nil || incoming == nil {
		return false
	}
	if existing.HoldingsComplete && !incoming.HoldingsComplete {
		return true
	}
	if !existing.HoldingsComplete && incoming.HoldingsComplete {
		return false
	}
	return existing.AsOfDate != "" && incoming.AsOfDate != "" &&
		incoming.AsOfDate < existing.AsOfDate
}

// retainedSnapshotClause describes the snapshot still visible after a failed
// composition refresh.
func (s *Service) retainedSnapshotClause(ctx context.Context, instrumentID string) string {
	latest, err := s.Store.GetLatestSnapshot(ctx, instrumentID)
	if err == nil && latest != nil && latest.AsOfDate != "" {
		return fmt.Sprintf("keeping snapshot from %s", latest.AsOfDate)
	}
	return "no previous snapshot exists; import a composition CSV or retry later"
}

func buildCompositionSnapshot(instrumentID, asOfDate string, holdings []model.ETFHolding, exposures []model.ETFExposureValue) model.ETFSnapshot {
	coverage := 0.0
	for _, h := range holdings {
		coverage += h.Weight
	}
	return model.ETFSnapshot{
		InstrumentID: instrumentID, AsOfDate: asOfDate, Source: "csv", SourceURL: "",
		HoldingsCoverage: coverage, Holdings: holdings, Exposures: exposures,
	}
}
