package amundi

import "testing"

func TestParseProduct(t *testing.T) {
	body := []byte(`{
		"products": [{
			"characteristics": {"SHARE_MARKETING_NAME": "Amundi Test ETF"},
			"currencies": {"BASE_CURRENCY": "USD"},
			"composition": {"compositionData": [
				{"compositionCharacteristics": {"date": "2026-12-30", "type": "EQUITY", "isin": "US0378331005", "name": "APPLE", "weight": 0.055, "currency": "USD", "sector": "Information Technology", "countryOfRisk": "United States"}},
				{"compositionCharacteristics": {"date": "2026-12-29", "type": "CASH", "name": "CASH", "weight": 0.005, "currency": "USD"}}
			]}
		}]
	}`)
	frag, err := parseProduct(body, "IE000TEST")
	if err != nil {
		t.Fatalf("parseProduct: %v", err)
	}
	if frag.AsOfDate != "2026-12-30" || frag.FundName != "Amundi Test ETF" || !frag.FullHoldings {
		t.Fatalf("unexpected fragment: %+v", frag)
	}
	if len(frag.Holdings) != 2 || frag.Holdings[0].Weight != 0.055 || frag.Holdings[0].Country != "United States" {
		t.Fatalf("unexpected holdings: %+v", frag.Holdings)
	}
}

func TestParseProductNotListed(t *testing.T) {
	if _, err := parseProduct([]byte(`{"products":[]}`), "IE000TEST"); err == nil {
		t.Fatal("expected not listed error")
	}
}
