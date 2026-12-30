package analytics

import (
	"math"
	"strings"
	"testing"
	"time"

	"portsim/api/internal/model"
)

func yearlyBars(firstYear, lastYear int, annualReturn float64) []model.Bar {
	origin := time.Date(firstYear, 1, 2, 0, 0, 0, 0, time.UTC)
	out := make([]model.Bar, 0, lastYear-firstYear+1)
	for y := firstYear; y <= lastYear; y++ {
		d := time.Date(y, 1, 2, 0, 0, 0, 0, time.UTC)
		elapsed := d.Sub(origin).Hours() / 24 / 365.25
		p := 100 * math.Pow(1+annualReturn, elapsed)
		out = append(out, model.Bar{Date: FormatDate(d), Close: p, AdjClose: p})
	}
	return out
}

func monthEndBars(start time.Time, count int, monthlyReturn float64) []model.Bar {
	out := make([]model.Bar, 0, count)
	for i := 0; i < count; i++ {
		d := time.Date(start.Year(), start.Month()+time.Month(i)+1, 0, 0, 0, 0, 0, time.UTC)
		p := 100 * math.Pow(1+monthlyReturn, float64(i))
		out = append(out, model.Bar{Date: FormatDate(d), Close: p, AdjClose: p})
	}
	return out
}

func TestProjectionCommonWindowPolicy(t *testing.T) {
	long := AssetSeries{
		Instrument: model.Instrument{ID: "long", Symbol: "LONG", Kind: "etf", Currency: "EUR"},
		Weight:     0.5, Bars: yearlyBars(2015, 2025, 0.05),
	}
	short := AssetSeries{
		Instrument: model.Instrument{ID: "short", Symbol: "SHORT", Kind: "etf", Currency: "EUR"},
		Weight:     0.5, Bars: yearlyBars(2019, 2025, 0.08),
	}
	assets := []AssetSeries{long, short}

	// A 10-year common window is refused when the shared span is only ~6 years.
	res, err := ComputeProjection(ProjectionInput{
		Assets: assets, BaseCurrency: "EUR", LookbackYears: 10, WindowMode: WindowModeCommon,
		InitialCapital: 10000, Years: 10,
	})
	if err != nil {
		t.Fatal(err)
	}
	if res.Valid {
		t.Fatalf("common 10Y projection should be invalid when common history is ~6 years")
	}
	if res.CommonHistory == nil || res.CommonHistory.Sufficient || res.CommonHistory.StartDate != "2019-01-02" || res.CommonHistory.EndDate != "2025-01-02" {
		t.Fatalf("unexpected common history: %+v", res.CommonHistory)
	}
	if res.CommonHistory.Years < 5.9 || res.CommonHistory.Years > 6.1 {
		t.Fatalf("common history years = %.3f, want ~6", res.CommonHistory.Years)
	}
	if len(res.MissingAssumptions) != 2 {
		t.Fatalf("missing assumptions = %v, want both holdings", res.MissingAssumptions)
	}
	for _, a := range res.Assumptions {
		if a.Used || a.Source != "missing" || a.CAGR != nil || !strings.Contains(a.Warning, "common history") {
			t.Fatalf("short common window should mark %s missing, got %+v", a.Symbol, a)
		}
	}

	// 5Y uses the common window starting in 2020 and recovers both CAGRs.
	res, err = ComputeProjection(ProjectionInput{
		Assets: assets, BaseCurrency: "EUR", LookbackYears: 5, WindowMode: WindowModeCommon,
		InitialCapital: 10000, Years: 10,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !res.Valid || res.PortfolioGrowth == nil {
		t.Fatalf("common 5Y should be valid, warnings=%v missing=%v", res.Warnings, res.MissingAssumptions)
	}
	approx(t, "common 5Y portfolio growth", *res.PortfolioGrowth, 0.065, 1e-6)
	if res.CommonHistory == nil || !res.CommonHistory.Sufficient {
		t.Fatalf("common 5Y history should be sufficient: %+v", res.CommonHistory)
	}
	if res.CommonHistory.AppliedStartDate != "2020-01-02" || res.CommonHistory.AppliedEndDate != "2025-01-02" {
		t.Fatalf("applied common window = %s..%s, want 2020-01-02..2025-01-02", res.CommonHistory.AppliedStartDate, res.CommonHistory.AppliedEndDate)
	}
	if res.CommonHistory.AppliedYears < 4.99 || res.CommonHistory.AppliedYears > 5.02 {
		t.Fatalf("applied common years = %.3f, want ~5", res.CommonHistory.AppliedYears)
	}
	for _, a := range res.Assumptions {
		if a.WindowStart != "2020-01-02" || a.WindowEnd != "2025-01-02" || a.Source != "historical" {
			t.Fatalf("%s window = %s..%s source=%s, want common 5Y window", a.Symbol, a.WindowStart, a.WindowEnd, a.Source)
		}
		if a.WindowYears < 4.99 || a.WindowYears > 5.02 {
			t.Fatalf("%s window years = %.3f, want ~5", a.Symbol, a.WindowYears)
		}
	}

	// Max lookback in common mode means the longest common window (~6 years).
	res, err = ComputeProjection(ProjectionInput{
		Assets: assets, BaseCurrency: "EUR", LookbackYears: 0, WindowMode: WindowModeCommon,
		InitialCapital: 10000, Years: 10,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !res.Valid || res.PortfolioGrowth == nil {
		t.Fatalf("common max lookback should be valid: %v", res.Warnings)
	}
	approx(t, "common max growth", *res.PortfolioGrowth, 0.065, 1e-6)
	for _, a := range res.Assumptions {
		if a.WindowStart != "2019-01-02" {
			t.Fatalf("%s max-window start = %s, want 2019-01-02", a.Symbol, a.WindowStart)
		}
	}

	// Per-holding mode keeps existing behaviour: long succeeds, short is missing.
	res, err = ComputeProjection(ProjectionInput{
		Assets: assets, BaseCurrency: "EUR", LookbackYears: 10, WindowMode: WindowModePerHolding,
		InitialCapital: 10000, Years: 10,
	})
	if err != nil {
		t.Fatal(err)
	}
	if res.Valid || len(res.MissingAssumptions) != 1 || res.MissingAssumptions[0] != "short" {
		t.Fatalf("per-holding 10Y should only miss short, got valid=%v missing=%v", res.Valid, res.MissingAssumptions)
	}
	if res.CommonHistory != nil {
		t.Fatalf("per-holding mode should not claim a common window: %+v", res.CommonHistory)
	}
	if res.Assumptions[0].WindowStart != "2015-01-02" || res.Assumptions[0].WindowEnd != "2025-01-02" {
		t.Fatalf("per-holding long window = %s..%s", res.Assumptions[0].WindowStart, res.Assumptions[0].WindowEnd)
	}

	// Overriding the short holding removes it from the common-window
	// requirement, so the long holding's 10-year window can be used.
	res, err = ComputeProjection(ProjectionInput{
		Assets: assets, BaseCurrency: "EUR", LookbackYears: 10, WindowMode: WindowModeCommon,
		InitialCapital: 10000, Years: 10, Overrides: map[string]float64{"short": 0.06},
	})
	if err != nil {
		t.Fatal(err)
	}
	if !res.Valid || res.PortfolioGrowth == nil {
		t.Fatalf("override should make common 10Y valid: %v", res.Warnings)
	}
	approx(t, "override common growth", *res.PortfolioGrowth, 0.055, 1e-6)
	if res.Assumptions[0].WindowStart != "2015-01-02" || res.Assumptions[0].WindowEnd != "2025-01-02" {
		t.Fatalf("override long window = %s..%s, want 2015..2025", res.Assumptions[0].WindowStart, res.Assumptions[0].WindowEnd)
	}
	if res.Assumptions[1].Source != "manual" || res.Assumptions[1].WindowStart != "" {
		t.Fatalf("override assumption = %+v, want manual with no window", res.Assumptions[1])
	}

	// Cash and manual overrides only: no historical window is needed.
	cashRes, err := ComputeProjection(ProjectionInput{
		Assets: []AssetSeries{
			{Instrument: model.Instrument{ID: "cash", Symbol: "CASH", Kind: "cash", Currency: "EUR"}, Weight: 0.5},
			short,
		},
		BaseCurrency: "EUR", LookbackYears: 10, WindowMode: WindowModeCommon, InitialCapital: 1000, Years: 5,
		Overrides: map[string]float64{"short": 0.04},
	})
	if err != nil {
		t.Fatal(err)
	}
	if !cashRes.Valid || cashRes.CommonHistory != nil {
		t.Fatalf("cash + overridden holding should need no common history: valid=%v history=%+v", cashRes.Valid, cashRes.CommonHistory)
	}
}

func TestHoldingOverviewStats(t *testing.T) {
	// 25 month-end observations from Dec 2022 to Dec 2024, each growing 1% per month.
	bars := monthEndBars(time.Date(2022, 12, 1, 0, 0, 0, 0, time.UTC), 25, 0.01)
	asset := AssetSeries{
		Instrument: model.Instrument{ID: "x", Symbol: "X", Name: "X Fund", Kind: "etf", Currency: "EUR"},
		Weight:     1, Bars: bars,
	}
	cagr := 0.07
	overview, err := ComputeHoldingOverview(HoldingOverviewInput{
		Asset: asset, BaseCurrency: "EUR", WindowMode: WindowModeCommon,
		Assumption: GrowthAssumption{
			InstrumentID: "x", Symbol: "X", Kind: "etf", Source: "historical", CAGR: &cagr,
			WindowStart: "2023-12-31", WindowEnd: "2024-12-31", WindowYears: 1, AvailableYears: 2,
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(overview.Growth) != 25 {
		t.Fatalf("growth points = %d, want 25", len(overview.Growth))
	}
	approx(t, "growth start", overview.Growth[0].Value, 10000, 1e-6)
	approx(t, "growth end", overview.Growth[24].Value, 10000*math.Pow(1.01, 24), 1e-6)
	if overview.FullHistory.StartDate != bars[0].Date || overview.FullHistory.EndDate != bars[24].Date || overview.FullHistory.Observations != 25 {
		t.Fatalf("full history = %+v", overview.FullHistory)
	}
	wantCAGR := math.Pow(math.Pow(1.01, 24), 1/overview.FullHistory.Years) - 1
	if overview.FullHistory.CAGR == nil {
		t.Fatal("missing full-history CAGR")
	}
	approx(t, "full-history CAGR", *overview.FullHistory.CAGR, wantCAGR, 1e-9)
	approx(t, "max drawdown", overview.FullHistory.MaxDrawdown, 0, 1e-12)

	// Monthly statistics: 24 returns of exactly 1%.
	approx(t, "monthly average", overview.Monthly.Average, 0.01, 1e-9)
	approx(t, "monthly best", overview.Monthly.BestMonth, 0.01, 1e-9)
	approx(t, "monthly worst", overview.Monthly.WorstMonth, 0.01, 1e-9)
	approx(t, "monthly volatility", overview.Monthly.Volatility, 0, 1e-9)
	if overview.Monthly.TotalMonths != 24 || overview.Monthly.PositiveMonths != 24 || overview.Monthly.BestMonthLabel == "" || overview.Monthly.WorstMonthLabel == "" {
		t.Fatalf("monthly stats = %+v", overview.Monthly)
	}
	if overview.Monthly.StartMonth != "2022-12" || overview.Monthly.EndMonth != "2024-12" {
		t.Fatalf("monthly period = %s..%s", overview.Monthly.StartMonth, overview.Monthly.EndMonth)
	}
	if len(overview.Monthly.Histogram) < 1 || len(overview.Monthly.Histogram) > 18 {
		t.Fatalf("monthly histogram bins = %d, want 1..18", len(overview.Monthly.Histogram))
	}
	histCount := 0
	for _, b := range overview.Monthly.Histogram {
		histCount += b.Count
	}
	if histCount != overview.Monthly.TotalMonths {
		t.Fatalf("monthly histogram counts sum to %d, want %d", histCount, overview.Monthly.TotalMonths)
	}

	// Yearly statistics from calendar-year closes.
	wantYear := math.Pow(1.01, 12) - 1
	if len(overview.Yearly.Returns) != 3 || overview.Yearly.TotalYears != 3 || overview.Yearly.PositiveYears != 2 {
		t.Fatalf("yearly returns = %+v", overview.Yearly)
	}
	if (overview.Yearly.BestYear != 2023 && overview.Yearly.BestYear != 2024) || overview.Yearly.WorstYear != 2022 {
		t.Fatalf("best/worst year = %d/%d", overview.Yearly.BestYear, overview.Yearly.WorstYear)
	}
	approx(t, "best year return", overview.Yearly.BestYearReturn, wantYear, 1e-9)
	approx(t, "yearly average", overview.Yearly.Average, wantYear*2/3, 1e-9)
	approx(t, "positive year share", overview.Yearly.PositiveYearShare, 2.0/3.0, 1e-9)

	// Applied assumption metadata is carried through unchanged.
	if overview.Applied.Source != "historical" || overview.Applied.WindowStart != "2023-12-31" || overview.Applied.WindowMode != WindowModeCommon {
		t.Fatalf("applied assumption = %+v", overview.Applied)
	}
	if overview.Applied.CAGR == nil {
		t.Fatal("applied CAGR is nil")
	}
	approx(t, "applied CAGR", *overview.Applied.CAGR, 0.07, 1e-12)

	// Cash has no market history and should not fabricate charts.
	cash, err := ComputeHoldingOverview(HoldingOverviewInput{
		Asset:        AssetSeries{Instrument: model.Instrument{ID: "cash", Symbol: "CASH", Kind: "cash", Currency: "EUR"}, Weight: 1},
		BaseCurrency: "EUR", WindowMode: WindowModeCommon,
		Assumption: GrowthAssumption{InstrumentID: "cash", Symbol: "CASH", Kind: "cash", Source: "cash"},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(cash.Growth) != 0 || cash.Monthly.TotalMonths != 0 || len(cash.Yearly.Returns) != 0 {
		t.Fatalf("cash overview should be empty: %+v", cash)
	}
}

func TestMonthlyReturnHistogram(t *testing.T) {
	if bins := monthlyReturnHistogram(nil); bins == nil || len(bins) != 0 {
		t.Fatalf("empty returns should yield a non-nil empty histogram, got %#v", bins)
	}
	equal := monthlyReturnHistogram([]float64{0.01, 0.01, 0.01})
	if len(equal) != 1 || equal[0].Count != 3 || equal[0].To <= equal[0].From {
		t.Fatalf("equal returns should yield one non-degenerate bin, got %+v", equal)
	}
	rets := []float64{-0.12, -0.08, -0.05, -0.02, -0.01, 0, 0.01, 0.02, 0.03, 0.04, 0.06, 0.09, 0.15}
	bins := monthlyReturnHistogram(rets)
	// ceil(sqrt(13)) = 4 clamps to the minimum of 8 bins.
	if len(bins) != 8 {
		t.Fatalf("bins = %d, want 8", len(bins))
	}
	if bins[0].From != -0.12 {
		t.Fatalf("first bin start = %.4f, want -0.12", bins[0].From)
	}
	approx(t, "last bin end", bins[len(bins)-1].To, 0.15, 1e-12)
	total := 0
	for i, b := range bins {
		total += b.Count
		if i > 0 && b.From != bins[i-1].To {
			t.Fatalf("bins are not contiguous at %d: %+v then %+v", i, bins[i-1], b)
		}
	}
	if total != len(rets) {
		t.Fatalf("bin counts sum to %d, want %d", total, len(rets))
	}
	// Outlier-ish ranges should cap at 18 bins.
	many := make([]float64, 600)
	for i := range many {
		many[i] = float64(i) / 600
	}
	if got := len(monthlyReturnHistogram(many)); got != 18 {
		t.Fatalf("large sample bins = %d, want 18", got)
	}
}

func TestBootstrapSimulationConstantReturnsAndHistogram(t *testing.T) {
	// 60 month-end observations, each growing exactly 1% per month.
	bars := monthEndBars(time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC), 60, 0.01)
	asset := AssetSeries{
		Instrument: model.Instrument{ID: "x", Symbol: "X", Kind: "etf", Currency: "EUR"},
		Weight:     1, Bars: bars,
	}
	in := OutcomeSimulationInput{
		Assets: []AssetSeries{asset}, BaseCurrency: "EUR", LookbackYears: 3,
		InitialCapital: 1000, MonthlyContribution: 100, TargetAmount: 5000, Years: 2,
		Paths: 200, BlockMonths: 6, RebalanceEveryMonths: 12,
	}
	res, err := ComputeOutcomeSimulation(in)
	if err != nil {
		t.Fatal(err)
	}
	if !res.Available || res.Terminal == nil || res.Window == nil {
		t.Fatalf("simulation should be available: %+v", res)
	}
	if res.Inputs.Paths != 200 || res.Inputs.BlockMonths != 6 || res.Inputs.RebalanceEveryMonths != 12 {
		t.Fatalf("inputs = %+v", res.Inputs)
	}
	if res.Window.Months != 36 || res.Window.StartDate != "2021-12-31" || res.Window.EndDate != "2024-12-31" {
		t.Fatalf("window = %+v, want 36 months from 2021-12-31", res.Window)
	}
	if len(res.Monthly) != 25 {
		t.Fatalf("monthly percentile points = %d, want 25", len(res.Monthly))
	}
	wantTerminal := 1000*math.Pow(1.01, 24) + 100*(math.Pow(1.01, 24)-1)/0.01
	approx(t, "terminal p10", res.Terminal.P10, wantTerminal, 1e-6)
	approx(t, "terminal p50", res.Terminal.P50, wantTerminal, 1e-6)
	approx(t, "terminal p90", res.Terminal.P90, wantTerminal, 1e-6)
	approx(t, "first month p50", res.Monthly[0].P50, 1000, 1e-9)
	approx(t, "last month p50", res.Monthly[24].P50, wantTerminal, 1e-6)
	if res.Monthly[24].P10 > res.Monthly[24].P25 || res.Monthly[24].P25 > res.Monthly[24].P50 ||
		res.Monthly[24].P50 > res.Monthly[24].P75 || res.Monthly[24].P75 > res.Monthly[24].P90 {
		t.Fatalf("percentiles are out of order: %+v", res.Monthly[24])
	}
	if res.TargetProbability == nil {
		t.Fatal("target probability missing")
	}
	approx(t, "target probability", *res.TargetProbability, 0, 1e-12)
	total := 0
	for _, b := range res.Histogram {
		total += b.Count
	}
	if total != 200 {
		t.Fatalf("histogram counts sum to %d, want 200", total)
	}
	if res.SingleMonthFallback {
		t.Fatal("6-month blocks should not be flagged as single-month fallback")
	}

	// Same inputs produce identical seeded results.
	again, err := ComputeOutcomeSimulation(in)
	if err != nil {
		t.Fatal(err)
	}
	approx(t, "seeded terminal p50", again.Terminal.P50, res.Terminal.P50, 1e-12)
	approx(t, "seeded probability", *again.TargetProbability, *res.TargetProbability, 1e-12)
	for i := range res.Monthly {
		approx(t, "seeded monthly p50", again.Monthly[i].P50, res.Monthly[i].P50, 1e-12)
	}
}

func TestBootstrapSimulationDefaultPaths(t *testing.T) {
	bars := monthEndBars(time.Date(2021, 1, 1, 0, 0, 0, 0, time.UTC), 48, 0.004)
	asset := AssetSeries{
		Instrument: model.Instrument{ID: "x", Symbol: "X", Kind: "etf", Currency: "EUR"},
		Weight:     1, Bars: bars,
	}
	res, err := ComputeOutcomeSimulation(OutcomeSimulationInput{
		Assets: []AssetSeries{asset}, BaseCurrency: "EUR", LookbackYears: 3,
		InitialCapital: 1000, MonthlyContribution: 50, TargetAmount: 2000, Years: 2,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !res.Available || res.Terminal == nil || res.TargetProbability == nil {
		t.Fatalf("default simulation should be available: %s", res.Reason)
	}
	if res.Inputs.Paths != DefaultSimulationPaths || DefaultSimulationPaths != 5000 {
		t.Fatalf("default paths = %d (constant %d), want 5000", res.Inputs.Paths, DefaultSimulationPaths)
	}
	total := 0
	for _, b := range res.Histogram {
		total += b.Count
	}
	if total != 5000 {
		t.Fatalf("histogram counts sum to %d, want 5000", total)
	}
}

func TestBootstrapSimulationShortHistoryAndFallback(t *testing.T) {
	// 19 month-end observations -> 18 common monthly returns, triggering the
	// single-month fallback for Max lookback.
	bars := monthEndBars(time.Date(2023, 6, 1, 0, 0, 0, 0, time.UTC), 19, 0.005)
	asset := AssetSeries{
		Instrument: model.Instrument{ID: "x", Symbol: "X", Kind: "etf", Currency: "EUR"},
		Weight:     1, Bars: bars,
	}
	res, err := ComputeOutcomeSimulation(OutcomeSimulationInput{
		Assets: []AssetSeries{asset}, BaseCurrency: "EUR", LookbackYears: 0,
		InitialCapital: 1000, Years: 2, Paths: 50,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !res.Available || !res.SingleMonthFallback || res.Inputs.BlockMonths != 1 {
		t.Fatalf("expected single-month fallback: available=%v fallback=%v block=%d reason=%s", res.Available, res.SingleMonthFallback, res.Inputs.BlockMonths, res.Reason)
	}
	if res.Window == nil || res.Window.Months != 18 {
		t.Fatalf("window = %+v, want 18 monthly returns", res.Window)
	}
	if len(res.Warnings) != 1 || !strings.Contains(res.Warnings[0], "individual months") {
		t.Fatalf("warnings = %v", res.Warnings)
	}

	// A holding with only one year of history cannot support a 3Y common
	// window for a 3Y lookback.
	long := AssetSeries{
		Instrument: model.Instrument{ID: "long", Symbol: "LONG", Kind: "etf", Currency: "EUR"},
		Weight:     0.5, Bars: monthEndBars(time.Date(2015, 1, 1, 0, 0, 0, 0, time.UTC), 120, 0.005),
	}
	short := AssetSeries{
		Instrument: model.Instrument{ID: "short", Symbol: "SHORT", Kind: "etf", Currency: "EUR"},
		Weight:     0.5, Bars: monthEndBars(time.Date(2024, 1, 1, 0, 0, 0, 0, time.UTC), 12, 0.005),
	}
	bad, err := ComputeOutcomeSimulation(OutcomeSimulationInput{
		Assets: []AssetSeries{long, short}, BaseCurrency: "EUR", LookbackYears: 3,
		InitialCapital: 1000, Years: 5, Paths: 50,
	})
	if err != nil {
		t.Fatal(err)
	}
	if bad.Available || bad.Terminal != nil {
		t.Fatalf("insufficient common history should be unavailable: %+v", bad)
	}
	if !strings.Contains(bad.Reason, "common history") || !strings.Contains(bad.Reason, "3 years") {
		t.Fatalf("unexpected unavailable reason: %q", bad.Reason)
	}

	// Cash-only plans are deterministic rather than simulated.
	cash, err := ComputeOutcomeSimulation(OutcomeSimulationInput{
		Assets:       []AssetSeries{{Instrument: model.Instrument{ID: "cash", Symbol: "CASH", Kind: "cash", Currency: "EUR"}, Weight: 1}},
		BaseCurrency: "EUR", InitialCapital: 1000, Years: 5,
	})
	if err != nil {
		t.Fatal(err)
	}
	if cash.Available || !strings.Contains(cash.Reason, "cash-only") {
		t.Fatalf("cash-only should be unavailable with explanation, got %+v", cash.Reason)
	}
}

func TestBootstrapSimulationAnnualRebalancingMatters(t *testing.T) {
	// Two anti-correlated assets: each month one rises 20% and the other falls
	// 10%. With 50/50 weights, annual rebalancing harvests that dispersion while
	// a drifting mix lets the weights run. At the 2-year horizon the rebalanced
	// median should differ from the never-rebalanced median.
	count := 30
	barsA := make([]model.Bar, 0, count)
	barsB := make([]model.Bar, 0, count)
	pa, pb := 100.0, 100.0
	for i := 0; i < count; i++ {
		d := time.Date(2022, time.January+time.Month(i), 0, 0, 0, 0, 0, time.UTC)
		if i > 0 {
			if i%2 == 0 {
				pa *= 1.20
				pb *= 0.90
			} else {
				pa *= 0.90
				pb *= 1.20
			}
		}
		barsA = append(barsA, model.Bar{Date: FormatDate(d), Close: pa, AdjClose: pa})
		barsB = append(barsB, model.Bar{Date: FormatDate(d), Close: pb, AdjClose: pb})
	}
	base := OutcomeSimulationInput{
		Assets: []AssetSeries{
			{Instrument: model.Instrument{ID: "a", Symbol: "A", Kind: "etf", Currency: "EUR"}, Weight: 0.5, Bars: barsA},
			{Instrument: model.Instrument{ID: "b", Symbol: "B", Kind: "etf", Currency: "EUR"}, Weight: 0.5, Bars: barsB},
		},
		BaseCurrency: "EUR", LookbackYears: 0, InitialCapital: 10000, TargetAmount: 10000,
		Years: 2, Paths: 1000, BlockMonths: 1, RebalanceEveryMonths: 12,
	}
	rebalanced, err := ComputeOutcomeSimulation(base)
	if err != nil {
		t.Fatal(err)
	}
	noRebalanceInput := base
	noRebalanceInput.RebalanceEveryMonths = 999
	noRebalance, err := ComputeOutcomeSimulation(noRebalanceInput)
	if err != nil {
		t.Fatal(err)
	}
	if !rebalanced.Available || !noRebalance.Available || rebalanced.Terminal == nil || noRebalance.Terminal == nil {
		t.Fatalf("simulations should be available: %s / %s", rebalanced.Reason, noRebalance.Reason)
	}
	// Both runs use the same seed (rebalancing is not part of the seed), so the
	// sampled rows are identical and only rebalancing differs.
	diff := rebalanced.Terminal.P50 - noRebalance.Terminal.P50
	if math.Abs(diff) < 100 {
		t.Fatalf("annual rebalancing barely changed the median: rebalanced=%.2f no-rebalance=%.2f", rebalanced.Terminal.P50, noRebalance.Terminal.P50)
	}
	// Each monthly draw has a +5% portfolio mean when weights are 50/50, so the
	// rebalanced median should comfortably beat the initial 10,000.
	if rebalanced.Terminal.P50 <= 10000 {
		t.Fatalf("rebalanced median %.2f should exceed the initial capital", rebalanced.Terminal.P50)
	}
}

func TestBootstrapSimulationResamplesJointRows(t *testing.T) {
	// Two assets with opposite monthly patterns: A rises in odd months, B in
	// even months. A joint bootstrap must apply each historical row to both
	// holdings, so the 50/50 rebalanced portfolio stays much less volatile than
	// either asset alone.
	count := 37
	barsA := make([]model.Bar, 0, count)
	barsB := make([]model.Bar, 0, count)
	pa, pb := 100.0, 100.0
	for i := 0; i < count; i++ {
		d := time.Date(2021, time.January+time.Month(i), 0, 0, 0, 0, 0, time.UTC)
		if i > 0 {
			if i%2 == 0 {
				pa *= 1.10
				pb *= 0.90
			} else {
				pa *= 0.90
				pb *= 1.10
			}
		}
		barsA = append(barsA, model.Bar{Date: FormatDate(d), Close: pa, AdjClose: pa})
		barsB = append(barsB, model.Bar{Date: FormatDate(d), Close: pb, AdjClose: pb})
	}
	in := OutcomeSimulationInput{
		Assets: []AssetSeries{
			{Instrument: model.Instrument{ID: "a", Symbol: "A", Kind: "etf", Currency: "EUR"}, Weight: 0.5, Bars: barsA},
			{Instrument: model.Instrument{ID: "b", Symbol: "B", Kind: "etf", Currency: "EUR"}, Weight: 0.5, Bars: barsB},
		},
		BaseCurrency: "EUR", LookbackYears: 0, InitialCapital: 10000, TargetAmount: 10000, Years: 3, Paths: 500, BlockMonths: 1,
	}
	res, err := ComputeOutcomeSimulation(in)
	if err != nil {
		t.Fatal(err)
	}
	if !res.Available || res.Terminal == nil {
		t.Fatalf("simulation should be available: %s", res.Reason)
	}
	// Each month one asset doubles-ish and the other halves-ish: total ends near
	// 10000 * 1.10 * 0.90 = 9900 per pair of months before rebalancing, rather
	// than the ~1.10^18 blow-up an independent/permuted-CAGR approach could make.
	if res.Terminal.P10 < 5000 || res.Terminal.P90 > 20000 {
		t.Fatalf("joint row preservation expected a contained terminal range, got %+v", res.Terminal)
	}
	if res.Terminal.P10 > res.Terminal.P50 || res.Terminal.P50 > res.Terminal.P90 {
		t.Fatalf("terminal percentiles out of order: %+v", res.Terminal)
	}
	if res.TargetProbability == nil {
		t.Fatal("missing target probability")
	}
	if *res.TargetProbability < 0 || *res.TargetProbability > 1 {
		t.Fatalf("probability %.3f out of bounds", *res.TargetProbability)
	}
}
