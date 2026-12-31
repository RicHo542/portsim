package analytics

import (
	"math"
	"testing"
	"time"

	"portsim/api/internal/model"
)

func approx(t *testing.T, name string, got, want, tol float64) {
	t.Helper()
	if math.Abs(got-want) > tol {
		t.Fatalf("%s = %.8f, want %.8f (tol %.8f)", name, got, want, tol)
	}
}

func TestScheduleDates(t *testing.T) {
	from := time.Date(2024, 1, 15, 0, 0, 0, 0, time.UTC)
	to := time.Date(2024, 12, 31, 0, 0, 0, 0, time.UTC)
	got := ReviewDates("quarterly", from, to)
	want := []string{"2024-03-31", "2024-06-30", "2024-09-30", "2024-12-31"}
	if len(got) != len(want) {
		t.Fatalf("quarterly dates = %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("quarterly date[%d] = %s, want %s", i, got[i], want[i])
		}
	}
	if n := NextReviewDate("annual", time.Date(2024, 6, 1, 0, 0, 0, 0, time.UTC)); n != "2024-12-31" {
		t.Fatalf("next annual = %s", n)
	}
	if n := NextReviewDate("quarterly", time.Date(2024, 12, 31, 0, 0, 0, 0, time.UTC)); n != "2025-03-31" {
		t.Fatalf("next quarter after review = %s", n)
	}
}

func TestPerformanceBuyAndHoldVersusRebalanced(t *testing.T) {
	// Asset A doubles over two years; asset B stays flat. Dates align with annual reviews.
	barsA := []model.Bar{
		{Date: "2022-12-31", Close: 100, AdjClose: 100},
		{Date: "2023-12-31", Close: 150, AdjClose: 150},
		{Date: "2024-12-31", Close: 200, AdjClose: 200},
	}
	barsB := []model.Bar{
		{Date: "2022-12-31", Close: 100, AdjClose: 100},
		{Date: "2023-12-31", Close: 100, AdjClose: 100},
		{Date: "2024-12-31", Close: 100, AdjClose: 100},
	}
	assets := []AssetSeries{
		{Instrument: model.Instrument{ID: "a", Symbol: "A", Kind: "stock", Currency: "EUR"}, Weight: 0.5, Bars: barsA},
		{Instrument: model.Instrument{ID: "b", Symbol: "B", Kind: "stock", Currency: "EUR"}, Weight: 0.5, Bars: barsB},
	}
	bh, err := ComputePerformance(PerformanceInput{Assets: assets, BaseCurrency: "EUR", InitialCapital: 10000, Range: "CUSTOM", From: "2022-12-31", To: "2024-12-31", Mode: "buy_and_hold"})
	if err != nil {
		t.Fatal(err)
	}
	// Start: 5000 in each. Ending: 5000*2 + 5000 = 15000.
	approx(t, "buy-and-hold end", bh.Metrics.EndValue, 15000, 1e-6)

	rb, err := ComputePerformance(PerformanceInput{Assets: assets, BaseCurrency: "EUR", InitialCapital: 10000, Range: "CUSTOM", From: "2022-12-31", To: "2024-12-31", Mode: "rebalanced", Schedule: "annual"})
	if err != nil {
		t.Fatal(err)
	}
	// 2023: A 5000 -> 7500, B flat: total 12500; rebalance to 6250/6250.
	// 2024: A rises 150 -> 200 (33.33%), B flat: 8333.33 + 6250 = 14583.33.
	approx(t, "rebalanced end", rb.Metrics.EndValue, 14583.33333333, 1e-4)
}

func TestPerformanceFxConversion(t *testing.T) {
	// USD asset flat in USD, EURUSD rises from 1.0 to 1.1 EUR per USD.
	bars := []model.Bar{
		{Date: "2024-01-02", Close: 100, AdjClose: 100},
		{Date: "2025-01-02", Close: 100, AdjClose: 100},
	}
	fx := []model.FXRate{{Date: "2024-01-02", Rate: 1.0}, {Date: "2025-01-02", Rate: 1.1}}
	assets := []AssetSeries{{
		Instrument: model.Instrument{ID: "usd", Symbol: "USD", Kind: "stock", Currency: "USD"},
		Weight:     1, Bars: bars, FX: fx,
	}}
	perf, err := ComputePerformance(PerformanceInput{Assets: assets, BaseCurrency: "EUR", InitialCapital: 1000, Range: "MAX"})
	if err != nil {
		t.Fatal(err)
	}
	approx(t, "fx-converted end value", perf.Metrics.EndValue, 1100, 1e-6)
	approx(t, "fx-converted return", perf.Metrics.TotalReturn, 0.10, 1e-9)
}

func TestProjectionMatchesRequiredContribution(t *testing.T) {
	start := time.Date(2016, 1, 4, 0, 0, 0, 0, time.UTC)
	end := start.AddDate(10, 0, 0)
	elapsed := end.Sub(start).Hours() / 24 / 365.25
	price := math.Pow(1.07, elapsed)
	bars := []model.Bar{
		{Date: FormatDate(start), Close: 100, AdjClose: 100},
		{Date: FormatDate(end), Close: 100 * price, AdjClose: 100 * price},
	}
	asset := AssetSeries{Instrument: model.Instrument{ID: "x", Symbol: "X", Kind: "etf", Currency: "EUR"}, Weight: 1, Bars: bars}
	res, err := ComputeProjection(ProjectionInput{
		Assets: []AssetSeries{asset}, BaseCurrency: "EUR", LookbackYears: 10, InitialCapital: 10000,
		MonthlyContribution: 500, TargetAmount: 500000, Years: 25,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !res.Valid || res.PortfolioGrowth == nil {
		t.Fatalf("projection invalid: %+v warnings=%v", res.MissingAssumptions, res.Warnings)
	}
	approx(t, "portfolio growth", *res.PortfolioGrowth, 0.07, 1e-4)
	rm := math.Pow(1+*res.PortfolioGrowth, 1.0/12.0) - 1
	check := futureValue(10000, res.RequiredMonthlyContribution, rm, 25*12)
	approx(t, "required contribution reaches target", check, 500000, 1e-4)
	if res.AlreadyOnTrack {
		t.Fatal("500/month at 7% should not already reach 500k from 10k in 25 years")
	}
	// Projection at 7% with 500 monthly should be below 500k.
	if res.ProjectedValue >= 500000 {
		t.Fatalf("projected value %.2f unexpectedly >= target", res.ProjectedValue)
	}
	// Required return with 500/month should solve the same target.
	if res.RequiredAnnualReturn == nil {
		t.Fatal("missing required annual return")
	}
	rm2 := math.Pow(1+*res.RequiredAnnualReturn, 1.0/12.0) - 1
	check2 := futureValue(10000, 500, rm2, 25*12)
	approx(t, "required return reaches target", check2, 500000, 1)

	// Short history must not be silently extrapolated.
	short := AssetSeries{Instrument: model.Instrument{ID: "short", Symbol: "S", Kind: "etf", Currency: "EUR", Name: "Short"}, Weight: 1, Bars: []model.Bar{
		{Date: "2024-01-02", Close: 100, AdjClose: 100}, {Date: "2025-01-02", Close: 110, AdjClose: 110},
	}}
	bad, err := ComputeProjection(ProjectionInput{Assets: []AssetSeries{short}, BaseCurrency: "EUR", LookbackYears: 5, InitialCapital: 10000, Years: 10})
	if err != nil {
		t.Fatal(err)
	}
	if bad.Valid || len(bad.MissingAssumptions) != 1 {
		t.Fatalf("short history should be invalid, got valid=%v missing=%v", bad.Valid, bad.MissingAssumptions)
	}
	// Manual override resolves it.
	override := map[string]float64{"short": 0.05}
	ok, err := ComputeProjection(ProjectionInput{Assets: []AssetSeries{short}, BaseCurrency: "EUR", LookbackYears: 5, InitialCapital: 10000, Years: 10, Overrides: override})
	if err != nil {
		t.Fatal(err)
	}
	if !ok.Valid {
		t.Fatalf("manual override should make the projection valid: %v", ok.Warnings)
	}
}

func TestExposureLookThroughAndOverlap(t *testing.T) {
	snap := &model.ETFSnapshot{
		AsOfDate: "2025-12-31", Source: "test", HoldingsCoverage: 0.20,
		Holdings: []model.ETFHolding{
			{Name: "Apple", ISIN: "US0378331005", Weight: 0.10, Rank: 1},
			{Name: "Microsoft Corp.", ISIN: "US5949181045", Weight: 0.10, Rank: 2},
		},
		Exposures: []model.ETFExposureValue{
			{Dimension: "country", Label: "United States", Weight: 0.70},
			{Dimension: "country", Label: "Japan", Weight: 0.20},
			{Dimension: "country", Label: "Other", Weight: 0.10},
			{Dimension: "sector", Label: "Technology", Weight: 0.60},
			{Dimension: "sector", Label: "Other", Weight: 0.40},
		},
	}
	holdings := []ExposureHolding{
		{Instrument: model.Instrument{ID: "etf", Symbol: "ETF", Name: "World ETF", Kind: "etf", Currency: "EUR"}, Weight: 0.6, Snapshot: snap},
		{Instrument: model.Instrument{ID: "aapl", Symbol: "AAPL", Name: "Apple Inc.", Kind: "stock", Currency: "USD", Country: "United States", Sector: "Technology"}, Weight: 0.3},
		{Instrument: model.Instrument{ID: "cash", Symbol: "CASH", Name: "Cash", Kind: "cash", Currency: "EUR"}, Weight: 0.1},
	}
	res := ComputeExposure(holdings)
	approx(t, "total weight", res.TotalWeight, 1.0, 1e-9)
	approx(t, "invested weight", res.InvestedWeight, 0.9, 1e-9)
	approx(t, "cash weight", res.CashWeight, 0.1, 1e-9)

	country := res.Dimensions["country"]
	// Known countries: US 0.6*0.7 + 0.3 = 0.72; Japan 0.12; Other bucket is unclassified.
	// Coverage is relative to invested assets: (0.72+0.12)/0.9.
	approx(t, "country coverage", country.Coverage, 0.84/0.9, 1e-9)
	approx(t, "country unknown", country.UnknownWeight, 0.06, 1e-9)
	var us, japan float64
	for _, r := range country.Rows {
		switch r.Label {
		case "United States":
			us = r.Weight
		case "Japan":
			japan = r.Weight
		}
	}
	approx(t, "US weight", us, 0.72, 1e-9)
	approx(t, "Japan weight", japan, 0.12, 1e-9)

	region := res.Dimensions["region"]
	var northAmerica float64
	for _, r := range region.Rows {
		if r.Label == "North America" {
			northAmerica = r.Weight
		}
	}
	approx(t, "North America weight", northAmerica, 0.72, 1e-9)

	// Company: ETF top-10 holdings cover 20% of the fund. Apple = 0.6*0.10 + 0.3 = 0.36.
	// Microsoft = 0.06. Known company coverage = 0.42 out of 0.90 invested.
	company := res.Dimensions["company"]
	approx(t, "company coverage", company.Coverage, 0.42/0.9, 1e-9)
	approx(t, "company unknown", company.UnknownWeight, 0.48, 1e-9)
	if len(company.Rows) != 2 || company.Rows[0].Label == "" {
		t.Fatalf("unexpected company rows: %+v", company.Rows)
	}
	apple := company.Rows[0]
	if apple.Weight < 0.359999 || apple.Weight > 0.360001 {
		t.Fatalf("Apple aggregate weight = %.6f, want 0.36", apple.Weight)
	}
	if len(apple.Contributors) != 2 {
		t.Fatalf("Apple contributors = %d, want 2 (ETF + direct)", len(apple.Contributors))
	}
	appleContribTotal := 0.0
	for _, c := range apple.Contributors {
		appleContribTotal += c.Weight
	}
	approx(t, "Apple contributor weight total", appleContribTotal, 0.36, 1e-9)
	// Contributors in every row must add up to the row weight (no double counting).
	for dimName, dim := range res.Dimensions {
		for _, row := range dim.Rows {
			total := 0.0
			for _, c := range row.Contributors {
				total += c.Weight
			}
			if math.Abs(total-row.Weight) > 1e-9 {
				t.Fatalf("%s/%s contributors sum to %.6f, want row weight %.6f", dimName, row.Label, total, row.Weight)
			}
		}
	}
	// Sector known: ETF Tech 0.36 + stock 0.3 = 0.66 (ETF Other excluded).
	sector := res.Dimensions["sector"]
	approx(t, "sector unknown", sector.UnknownWeight, 0.24, 1e-9)

	// Guardrails.
	minUS := 0.70
	maxUS := 0.70
	evals := EvaluateConstraints(res.Dimensions, []model.ExposureConstraint{
		{ID: "1", Dimension: "country", Label: "United States", MinWeight: &minUS, MaxWeight: &maxUS},
	})
	if len(evals) != 1 || evals[0].Status != "violation" || evals[0].ActualWeight != 0.72 {
		t.Fatalf("expected US maximum violation, got %+v", evals)
	}
	// A minimum on Japan (0.12) is unverified against a 15% floor because 6% of the portfolio is unclassified.
	minJapan := 0.15
	evals = EvaluateConstraints(res.Dimensions, []model.ExposureConstraint{
		{ID: "2", Dimension: "country", Label: "Japan", MinWeight: &minJapan},
	})
	if len(evals) != 1 || evals[0].Status != "unverified" {
		t.Fatalf("expected Japan minimum unverified, got %+v", evals)
	}
}

func TestExposureOtherInstrumentUnclassified(t *testing.T) {
	holdings := []ExposureHolding{
		{Instrument: model.Instrument{ID: "gold", Symbol: "EWG2.SG", Name: "EUWAX Gold II", Kind: "other", Currency: "EUR"}, Weight: 0.4},
		{Instrument: model.Instrument{ID: "aapl", Symbol: "AAPL", Name: "Apple Inc.", Kind: "stock", Currency: "USD", Country: "United States", Sector: "Technology"}, Weight: 0.6},
	}
	res := ComputeExposure(holdings)
	approx(t, "invested weight", res.InvestedWeight, 1.0, 1e-9)

	// Asset class: the "other" instrument is its own bucket, not Equities.
	var equities, other float64
	for _, r := range res.Dimensions["assetClass"].Rows {
		switch r.Label {
		case "Equities":
			equities = r.Weight
		case "Other":
			other = r.Weight
		}
	}
	approx(t, "equities asset class", equities, 0.6, 1e-9)
	approx(t, "other asset class", other, 0.4, 1e-9)

	// An "other" instrument has no country/sector/company data: its weight is
	// carried as unclassified rather than guessed.
	for _, dim := range []string{"region", "country", "sector", "company"} {
		d := res.Dimensions[dim]
		approx(t, dim+" coverage", d.Coverage, 0.6, 1e-9)
		approx(t, dim+" unknown", d.UnknownWeight, 0.4, 1e-9)
	}
	for _, r := range res.Dimensions["company"].Rows {
		if r.Label == "EUWAX Gold II" {
			t.Fatalf("other instrument must not appear as its own company: %+v", res.Dimensions["company"].Rows)
		}
	}
}

func TestExposureFullHoldingsNoTopHoldingsWarning(t *testing.T) {
	snap := &model.ETFSnapshot{
		AsOfDate: "2026-12-30", Source: "ishares", HoldingsComplete: true, HoldingsCoverage: 0.99,
		Holdings: []model.ETFHolding{{Name: "Apple", Weight: 0.05, Rank: 1}},
		Exposures: []model.ETFExposureValue{
			{Dimension: "country", Label: "United States", Weight: 0.70},
			{Dimension: "sector", Label: "Technology", Weight: 0.30},
		},
	}
	res := ComputeExposure([]ExposureHolding{{Instrument: model.Instrument{ID: "x", Symbol: "FULL", Name: "Full ETF", Kind: "etf"}, Weight: 1, Snapshot: snap}})
	for _, w := range res.Warnings {
		if w != "" {
			t.Fatalf("complete holdings must not produce a top-holding coverage warning, got %q", w)
		}
	}
	snap.HoldingsComplete = false
	snap.HoldingsCoverage = 0.25
	res = ComputeExposure([]ExposureHolding{{Instrument: model.Instrument{ID: "x", Symbol: "TOP10", Name: "Top10 ETF", Kind: "etf"}, Weight: 1, Snapshot: snap}})
	if len(res.Warnings) == 0 {
		t.Fatal("partial holdings should keep the top-holdings warning")
	}
}

func TestPerformanceCashOnlyRange(t *testing.T) {
	assets := []AssetSeries{{
		Instrument: model.Instrument{ID: "cash", Symbol: "CASH", Kind: "cash", Currency: "EUR"},
		Weight:     1,
	}}
	perf, err := ComputePerformance(PerformanceInput{Assets: assets, BaseCurrency: "EUR", InitialCapital: 10000, Range: "5Y"})
	if err != nil {
		t.Fatal(err)
	}
	if len(perf.Series) < 50 {
		t.Fatalf("cash-only 5Y series has only %d points", len(perf.Series))
	}
	approx(t, "cash end value", perf.Metrics.EndValue, 10000, 1e-9)
	approx(t, "cash total return", perf.Metrics.TotalReturn, 0, 1e-12)
	approx(t, "cash CAGR", perf.Metrics.CAGR, 0, 1e-12)
	if perf.Metrics.Years < 4.9 || perf.Metrics.Years > 5.1 {
		t.Fatalf("cash-only 5Y window spans %.2f years", perf.Metrics.Years)
	}
	if len(perf.Warnings) != 0 {
		t.Fatalf("unexpected cash-only warnings: %v", perf.Warnings)
	}
}

func TestRebalanceCheckAndSimulation(t *testing.T) {
	aBars := []model.Bar{
		{Date: "2022-12-30", Close: 100, AdjClose: 100},
		{Date: "2023-12-29", Close: 120, AdjClose: 120},
		{Date: "2024-12-31", Close: 140, AdjClose: 140},
		{Date: "2025-12-31", Close: 150, AdjClose: 150},
	}
	bBars := []model.Bar{
		{Date: "2022-12-30", Close: 100, AdjClose: 100},
		{Date: "2023-12-29", Close: 100, AdjClose: 100},
		{Date: "2024-12-31", Close: 100, AdjClose: 100},
		{Date: "2025-12-31", Close: 100, AdjClose: 100},
	}
	assets := []AssetSeries{
		{Instrument: model.Instrument{ID: "a", Symbol: "A", Name: "A", Kind: "etf", Currency: "EUR"}, Weight: 0.6, Bars: aBars},
		{Instrument: model.Instrument{ID: "b", Symbol: "B", Name: "B", Kind: "stock", Currency: "EUR"}, Weight: 0.4, Bars: bBars},
	}
	targets := []model.TargetWeight{{InstrumentID: "a", Weight: 0.5}, {InstrumentID: "b", Weight: 0.5}}
	checkAssets := []AssetSeries{
		{Instrument: model.Instrument{ID: "a", Symbol: "A", Name: "A", Kind: "etf", Currency: "EUR"}, Weight: 0.60, Bars: aBars},
		{Instrument: model.Instrument{ID: "b", Symbol: "B", Name: "B", Kind: "stock", Currency: "EUR"}, Weight: 0.30, Bars: bBars},
		{Instrument: model.Instrument{ID: "c", Symbol: "C", Name: "Cash", Kind: "cash", Currency: "EUR"}, Weight: 0.10},
	}
	checkTargets := []model.TargetWeight{{InstrumentID: "a", Weight: 0.45}, {InstrumentID: "b", Weight: 0.35}, {InstrumentID: "c", Weight: 0.20}}
	check, err := ComputeRebalanceCheck(RebalanceCheckInput{
		Assets: checkAssets, Targets: checkTargets, Schedule: "quarterly", BandType: "absolute", BandValue: 0.05,
		MinTrade: 80, CostBps: 10, Value: 1000,
	}, "EUR")
	if err != nil {
		t.Fatal(err)
	}
	if !check.Breached || len(check.BreachedRows) != 2 {
		t.Fatalf("expected breach (A and C), got breached=%v rows=%v", check.Breached, check.BreachedRows)
	}
	var sellA, buyB, buyC float64
	for _, row := range check.Rows {
		switch row.InstrumentID {
		case "a":
			sellA = row.TradeAmount
			if row.Action != "Sell" || row.BelowMinimum {
				t.Fatalf("A row unexpected: %+v", row)
			}
			if row.ApproxShares == nil {
				t.Fatal("expected approximate shares for stock trade")
			}
		case "b":
			buyB = row.TradeAmount
			if row.Action != "Buy" || !row.BelowMinimum {
				t.Fatalf("B row should be a buy below the 80 minimum: %+v", row)
			}
		case "c":
			buyC = row.TradeAmount
			if row.Action != "Buy" || row.BelowMinimum {
				t.Fatalf("C row unexpected: %+v", row)
			}
		}
	}
	approx(t, "sell A", sellA, -150, 1e-6)
	approx(t, "buy B", buyB, 50, 1e-6)
	approx(t, "buy C", buyC, 100, 1e-6)
	// Total absolute trade = 300; one-way turnover = 300/(2*1000) = 0.15.
	approx(t, "turnover", check.TotalTurnover, 0.15, 1e-9)
	approx(t, "estimated cost", check.EstimatedCost, 300*0.0010, 1e-9)

	sim, err := SimulateRebalancing(SimulationInput{
		Assets: assets, Targets: targets, BaseCurrency: "EUR", Schedule: "annual", BandType: "absolute",
		BandValue: 0.05, CostBps: 10, From: "2022-12-30", To: "2025-12-31", InitialValue: 1000,
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(sim.Events) == 0 {
		t.Fatal("expected at least one rebalance event")
	}
	// At the first annual review (2023-12-29) A has drifted above 50%, so a rebalance must happen.
	if sim.Events[0].Date != "2023-12-29" {
		t.Fatalf("first rebalance date = %s, want 2023-12-29", sim.Events[0].Date)
	}
	// After rebalancing the first event, target weights are restored.
	for _, e := range sim.Events {
		if e.MaxDriftBefore <= 0.05 {
			t.Fatalf("event on %s was not triggered by drift: %.4f", e.Date, e.MaxDriftBefore)
		}
	}
	if sim.Summary.RebalanceCount != len(sim.Events) || sim.Summary.RebalanceCount == 0 {
		t.Fatalf("summary count mismatch: %+v", sim.Summary)
	}
	if len(sim.Series) == 0 {
		t.Fatal("simulation should return a drift series for charting")
	}
	if sim.BandType != "absolute" || sim.BandValue != 0.05 {
		t.Fatalf("simulation band metadata = %s %.3f", sim.BandType, sim.BandValue)
	}
	driftOn := map[string]float64{}
	for _, p := range sim.Series {
		driftOn[p.Date] = p.MaxDrift
	}
	// On a rebalance date the plotted drift resets toward target while the event
	// marker reports the pre-rebalance drift that triggered it.
	for _, e := range sim.Events {
		if _, ok := driftOn[e.Date]; !ok {
			t.Fatalf("series missing event date %s", e.Date)
		}
		if driftOn[e.Date] > e.MaxDriftBefore {
			t.Fatalf("post-rebalance drift %.4f on %s should not exceed pre-rebalance %.4f", driftOn[e.Date], e.Date, e.MaxDriftBefore)
		}
	}
}
