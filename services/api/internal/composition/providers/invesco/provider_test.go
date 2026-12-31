package invesco

import "testing"

func TestParseHoldings(t *testing.T) {
	body := []byte(`{
		"effectiveDate": "2026-12-30",
		"numberOfHoldings": 2,
		"holdings": [
			{"name": "APPLE &amp; CO", "isin": "US0378331005", "weight": 5.5, "currency": "USD"},
			{"name": "CASH", "weight": 0.5, "currency": "USD"}
		]
	}`)
	frag, err := parseHoldings(body)
	if err != nil {
		t.Fatalf("parseHoldings: %v", err)
	}
	if frag.AsOfDate != "2026-12-30" || len(frag.Holdings) != 2 {
		t.Fatalf("unexpected fragment: %+v", frag)
	}
	if frag.Holdings[0].Name != "APPLE & CO" || frag.Holdings[0].Weight != 0.055 {
		t.Fatalf("unexpected holding: %+v", frag.Holdings[0])
	}
}

func TestParseHoldingsNoHoldingsKey(t *testing.T) {
	if _, err := parseHoldings([]byte(`{}`)); err == nil {
		t.Fatal("expected not listed error")
	}
}
