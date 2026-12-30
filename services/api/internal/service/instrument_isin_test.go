package service

import (
	"testing"

	"portsim/api/internal/etf"
	"portsim/api/internal/model"
)

func TestIsValidISIN(t *testing.T) {
	valid := []string{
		"IE00B4L5Y983", // iShares Core MSCI World
		"DE0005933972", // iShares TecDAX
		"IE00BGV5VN51", // Xtrackers AI & Big Data
		"IE000BI8OT95", // Amundi Core MSCI World
		"IE0032077012", // Invesco EQQQ
	}
	for _, isin := range valid {
		if !isValidISIN(isin) {
			t.Errorf("isValidISIN(%q) = false, want true", isin)
		}
	}
	invalid := []string{
		"", "IE00B4L5Y98", "IE00B4L5Y9830", "IE00B4L5Y984",
		"XX00B4L5Y983", "ie00b4l5y983", "IE00B4L5Y98!", "US0378331005X",
	}
	for _, isin := range invalid {
		if isValidISIN(isin) {
			t.Errorf("isValidISIN(%q) = true, want false", isin)
		}
	}
}

func TestAssessISINMatch(t *testing.T) {
	exs2 := &model.Instrument{Symbol: "EXS2.DE", ProviderSymbol: "EXS2.DE", Name: "iShares TecDAX UCITS ETF (DE)"}
	profile := &etf.Profile{
		ISIN: "DE0005933972", Name: "iShares TecDAX UCITS ETF (DE)", Ticker: "EXS2",
		Listings: []etf.Listing{{Code: "xetr", Ticker: "EXS2", Reuters: "TECDAXEX.DE"}},
	}
	if m := assessISINMatch(exs2, profile); !m.Matched || m.Basis != "ticker and name" {
		t.Fatalf("expected EXS2 match by ticker and name, got %+v", m)
	}

	// Ticker collision: ProShares US EQQQ must not match the Invesco UCITS EQQQ fund.
	proShares := &model.Instrument{Symbol: "EQQQ", ProviderSymbol: "EQQQ", Name: "ProShares Ultra QQQ Equal Weight"}
	eqqqProfile := &etf.Profile{
		ISIN: "IE0032077012", Name: "Invesco EQQQ Nasdaq-100 UCITS ETF", Ticker: "EQQQ",
		Listings: []etf.Listing{{Code: "xetr", Ticker: "EQQQ", Reuters: "EQQQ.DE"}},
	}
	if m := assessISINMatch(proShares, eqqqProfile); m.Matched || !m.TickerMatched || m.NameScore != 0 {
		t.Fatalf("expected EQQQ ticker collision to be rejected, got %+v", m)
	}

	// justETF's default ticker differs from the XETRA listing; the listing ticker still matches.
	mwre := &model.Instrument{Symbol: "MWRE.DE", ProviderSymbol: "MWRE.DE", Name: "Amundi Core MSCI World UCITS ETF Acc"}
	mwreProfile := &etf.Profile{
		ISIN: "IE000BI8OT95", Name: "Amundi Core MSCI World UCITS ETF Acc", Ticker: "MWRD",
		Listings: []etf.Listing{
			{Code: "xpar", Ticker: "MWRD", Reuters: "MWRD.PA"},
			{Code: "xetr", Ticker: "MWRE", Reuters: "MWRE.DE"},
		},
	}
	if m := assessISINMatch(mwre, mwreProfile); !m.Matched {
		t.Fatalf("expected MWRE match via XETRA listing, got %+v", m)
	}

	// Different fund in the same family must not match even though names overlap.
	iwda := &model.Instrument{Symbol: "EUNL.DE", ProviderSymbol: "EUNL.DE", Name: "iShares Core MSCI World UCITS ETF"}
	other := &etf.Profile{
		ISIN: "DE0002635307", Name: "iShares STOXX Europe 600 UCITS ETF", Ticker: "EXSA",
		Listings: []etf.Listing{{Code: "xetr", Ticker: "EXSA", Reuters: "EXSA.DE"}},
	}
	if m := assessISINMatch(iwda, other); m.Matched {
		t.Fatalf("expected unrelated fund to be rejected, got %+v", m)
	}
}
