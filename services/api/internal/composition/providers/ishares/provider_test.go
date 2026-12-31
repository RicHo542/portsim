package ishares

import "testing"

func TestParseIndexAndHoldings(t *testing.T) {
	indexBody := []byte(`{
		"251882": {"isin": {"r": "IE00B4L5Y983"}, "portfolioId": {"r": 251882}, "fundName": {"r": "iShares Core MSCI World UCITS ETF USD"}, "seriesBaseCurrencyCode": "USD"},
		"999": {"r": {"isin": "IE0000000001", "portfolioId": "999", "fundName": "Wrapped"}}
	}`)
	idx, err := parseIndex(indexBody)
	if err != nil {
		t.Fatalf("parseIndex: %v", err)
	}
	e, ok := idx["IE00B4L5Y983"]
	if !ok || e.PortfolioID != "251882" || e.Currency != "USD" {
		t.Fatalf("unexpected index entry: %+v", e)
	}
	if e, ok := idx["IE0000000001"]; !ok || e.PortfolioID != "999" {
		t.Fatalf("wrapped index entry not parsed: %+v", e)
	}

	holdingsBody := []byte(`{
		"componentsByNameMap": {"holdings": {"containersByNameMap": {"all": {"dataPointsByNameMap": {
			"asOfDate": {"value": 20261230},
			"issueName": {"value": ["APPLE", "CASH"]},
			"holdingPercent": {"value": [5.5, 0.5]},
			"isin": {"value": ["US0378331005", ""]},
			"ticker": {"value": ["AAPL", ""]},
			"countryOfRisk": {"value": ["United States", "United States"]},
			"sectorName": {"value": ["Information Technology", ""]},
			"marketCurrencyCode": {"value": ["USD", "USD"]},
			"assetClass": {"value": ["Equity", "Cash"]}
		}}}}}
	}`)
	holdings, asOf, err := parseHoldings(holdingsBody)
	if err != nil {
		t.Fatalf("parseHoldings: %v", err)
	}
	if asOf != "2026-12-30" {
		t.Fatalf("asOf = %q", asOf)
	}
	if len(holdings) != 2 || holdings[0].Name != "APPLE" || holdings[0].Weight != 0.055 || holdings[0].Country != "United States" {
		t.Fatalf("unexpected holdings: %+v", holdings)
	}
}
