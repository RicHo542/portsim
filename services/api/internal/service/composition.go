package service

import (
	"context"
	"encoding/csv"
	"errors"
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
