package ishares

import (
	"encoding/json"
	"fmt"
	"strconv"
	"strings"

	"portsim/api/internal/composition"
)

func openObject(v any) map[string]any {
	m, _ := v.(map[string]any)
	return m
}

// unwrap handles the {"r": raw, "d": display} wrapper some screener values use.
func unwrap(v any) any {
	if m, ok := v.(map[string]any); ok {
		if raw, ok := m["r"]; ok {
			return raw
		}
	}
	return v
}

func scalarText(v any) string {
	switch t := v.(type) {
	case string:
		return strings.TrimSpace(t)
	case json.Number:
		return t.String()
	case float64:
		return strconv.FormatFloat(t, 'f', -1, 64)
	case bool:
		return strconv.FormatBool(t)
	default:
		return ""
	}
}

func toNumber(v any) (float64, bool) {
	switch t := v.(type) {
	case json.Number:
		f, err := t.Float64()
		return f, err == nil
	case float64:
		return t, true
	case string:
		f, err := strconv.ParseFloat(strings.TrimSpace(t), 64)
		return f, err == nil
	default:
		return 0, false
	}
}

func decode(body []byte) (map[string]any, error) {
	dec := json.NewDecoder(strings.NewReader(string(body)))
	dec.UseNumber()
	var top map[string]any
	if err := dec.Decode(&top); err != nil {
		return nil, err
	}
	return top, nil
}

func parseIndex(body []byte) (map[string]indexEntry, error) {
	top, err := decode(body)
	if err != nil {
		return nil, fmt.Errorf("decode JSON: %w", err)
	}
	if len(top) == 0 {
		return nil, fmt.Errorf("empty product index")
	}
	out := make(map[string]indexEntry, len(top))
	for _, value := range top {
		raw := openObject(unwrap(value))
		if raw == nil {
			continue
		}
		isin := strings.ToUpper(scalarText(unwrap(raw["isin"])))
		if isin == "" {
			continue
		}
		portfolioID := scalarText(unwrap(raw["portfolioId"]))
		if _, err := assertPortfolioID(portfolioID); err != nil {
			continue
		}
		out[isin] = indexEntry{
			PortfolioID: portfolioID,
			FundName:    scalarText(unwrap(raw["fundName"])),
			Currency:    scalarText(unwrap(raw["seriesBaseCurrencyCode"])),
		}
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("product index contained no usable entries")
	}
	return out, nil
}

func formatAsOf(v any) (string, error) {
	s := scalarText(unwrap(v))
	if len(s) != 8 {
		return "", fmt.Errorf("missing or invalid asOfDate %q", s)
	}
	for _, r := range s {
		if r < '0' || r > '9' {
			return "", fmt.Errorf("invalid asOfDate %q", s)
		}
	}
	return s[:4] + "-" + s[4:6] + "-" + s[6:], nil
}

func parseHoldings(body []byte) ([]composition.Holding, string, error) {
	top, err := decode(body)
	if err != nil {
		return nil, "", fmt.Errorf("decode JSON: %w", err)
	}
	node := any(top)
	for _, key := range []string{"componentsByNameMap", "holdings", "containersByNameMap", "all", "dataPointsByNameMap"} {
		m := openObject(node)
		if m == nil {
			return nil, "", fmt.Errorf("holdings path missing at %q", key)
		}
		node = m[key]
	}
	points := openObject(node)
	if points == nil {
		return nil, "", fmt.Errorf("holdings data points missing")
	}
	names := column(points, "issueName")
	weights := column(points, "holdingPercent")
	if names == nil || weights == nil {
		return nil, "", fmt.Errorf("holdings columns missing")
	}
	cols := map[string][]any{
		"isin":               column(points, "isin"),
		"ticker":             column(points, "ticker"),
		"countryOfRisk":      column(points, "countryOfRisk"),
		"sectorName":         column(points, "sectorName"),
		"marketCurrencyCode": column(points, "marketCurrencyCode"),
		"assetClass":         column(points, "assetClass"),
	}
	cell := func(col string, i int) any {
		values := cols[col]
		if i < len(values) {
			return values[i]
		}
		return nil
	}
	holdings := make([]composition.Holding, 0, len(names))
	for i, nameVal := range names {
		name := composition.CleanText(scalarText(nameVal))
		if name == "" || i >= len(weights) {
			continue
		}
		pct, ok := toNumber(weights[i])
		if !ok || pct <= 0 {
			continue
		}
		holdings = append(holdings, composition.Holding{
			Name:       name,
			Weight:     pct / 100,
			ISIN:       scalarText(cell("isin", i)),
			Ticker:     scalarText(cell("ticker", i)),
			Country:    scalarText(cell("countryOfRisk", i)),
			Sector:     scalarText(cell("sectorName", i)),
			AssetClass: scalarText(cell("assetClass", i)),
			Currency:   scalarText(cell("marketCurrencyCode", i)),
		})
	}
	if len(holdings) == 0 {
		return nil, "", fmt.Errorf("no holdings parsed from response")
	}
	asOfValue := any(nil)
	if as := openObject(points["asOfDate"]); as != nil {
		asOfValue = as["value"]
	}
	asOf, err := formatAsOf(asOfValue)
	if err != nil {
		return nil, "", err
	}
	return holdings, asOf, nil
}

func column(points map[string]any, key string) []any {
	obj := openObject(points[key])
	if obj == nil {
		return nil
	}
	values, _ := obj["value"].([]any)
	return values
}
