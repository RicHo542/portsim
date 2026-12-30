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
	"portsim/api/internal/model"
)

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

// refreshComposition fetches, validates and stores the latest justETF
// composition snapshot for an ETF. Fetch validates the page before returning,
// so a failure here never touches the last good snapshot; the returned warning
// says what is still in use.
func (s *Service) refreshComposition(ctx context.Context, in *model.Instrument) []string {
	if in.ISIN == "" {
		return []string{fmt.Sprintf("%s has no ISIN and no matching justETF fund was found by ticker (US-domiciled funds are not covered by justETF). Use Edit on the Data page to add an ISIN manually, or import a composition CSV.", in.Symbol)}
	}
	snapshot, err := s.ETF.Fetch(ctx, in.ISIN)
	if err != nil {
		return []string{fmt.Sprintf("justETF composition refresh failed for %s (%s): %v; %s.", in.Symbol, in.ISIN, err, s.retainedSnapshotClause(ctx, in.ID))}
	}
	snapshot.InstrumentID = in.ID
	if existing, err := s.Store.GetLatestSnapshot(ctx, in.ID); err == nil && shouldKeepExistingSnapshot(existing, snapshot) {
		return []string{fmt.Sprintf("justETF returned an older composition snapshot for %s (%s) as of %s; keeping snapshot from %s.", in.Symbol, in.ISIN, snapshot.AsOfDate, existing.AsOfDate)}
	}
	if _, err := s.Store.SaveSnapshot(ctx, *snapshot); err != nil {
		return []string{fmt.Sprintf("Could not save ETF composition for %s: %v; %s.", in.Symbol, err, s.retainedSnapshotClause(ctx, in.ID))}
	}
	return nil
}

// shouldKeepExistingSnapshot prevents an older justETF page from replacing a
// newer stored snapshot.
func shouldKeepExistingSnapshot(existing, incoming *model.ETFSnapshot) bool {
	return existing != nil && incoming != nil &&
		existing.AsOfDate != "" && incoming.AsOfDate != "" &&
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
