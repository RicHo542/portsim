package analytics

import (
	"errors"
	"fmt"
	"math"
	"sort"
	"time"
)

const (
	WindowModeCommon     = "common"
	WindowModePerHolding = "per_holding"
)

// IsValidWindowMode reports whether mode is a supported history-window policy.
func IsValidWindowMode(mode string) bool {
	return mode == WindowModeCommon || mode == WindowModePerHolding
}

type ProjectionInput struct {
	Assets              []AssetSeries
	BaseCurrency        string
	LookbackYears       int // 0 means maximum available history
	WindowMode          string
	InitialCapital      float64
	MonthlyContribution float64
	TargetAmount        float64
	Years               int
	Overrides           map[string]float64
}

type GrowthAssumption struct {
	InstrumentID   string   `json:"instrumentId"`
	Symbol         string   `json:"symbol"`
	Name           string   `json:"name"`
	Kind           string   `json:"kind"`
	Weight         float64  `json:"weight"`
	CAGR           *float64 `json:"cagr"`
	Source         string   `json:"source"` // historical, manual, cash, missing
	AvailableYears float64  `json:"availableYears"`
	WindowStart    string   `json:"windowStart,omitempty"`
	WindowEnd      string   `json:"windowEnd,omitempty"`
	WindowYears    float64  `json:"windowYears,omitempty"`
	Sufficient     bool     `json:"sufficient"`
	Used           bool     `json:"used"`
	Warning        string   `json:"warning,omitempty"`
}

// CommonHistoryInfo describes the date span for which every holding that needs
// historical growth has a usable price and FX conversion. Years is the full
// available common span, not the possibly shorter selected lookback.
type CommonHistoryInfo struct {
	StartDate        string  `json:"startDate"`
	EndDate          string  `json:"endDate"`
	Years            float64 `json:"years"`
	RequestedYears   int     `json:"requestedYears"`
	Sufficient       bool    `json:"sufficient"`
	AppliedStartDate string  `json:"appliedStartDate,omitempty"`
	AppliedEndDate   string  `json:"appliedEndDate,omitempty"`
	AppliedYears     float64 `json:"appliedYears,omitempty"`
}

type ProjectionPoint struct {
	Month int     `json:"month"`
	Label string  `json:"label"`
	Value float64 `json:"value"`
}

type ProjectionInputs struct {
	InitialCapital      float64 `json:"initialCapital"`
	MonthlyContribution float64 `json:"monthlyContribution"`
	TargetAmount        float64 `json:"targetAmount"`
	Years               int     `json:"years"`
	LookbackYears       int     `json:"lookbackYears"`
	WindowMode          string  `json:"windowMode"`
}

type ProjectionResult struct {
	Valid                       bool               `json:"valid"`
	Inputs                      ProjectionInputs   `json:"inputs"`
	CommonHistory               *CommonHistoryInfo `json:"commonHistory,omitempty"`
	PortfolioGrowth             *float64           `json:"portfolioGrowth"`
	ProjectedValue              float64            `json:"projectedValue"`
	Surplus                     float64            `json:"surplus"`
	RequiredMonthlyContribution float64            `json:"requiredMonthlyContribution"`
	RequiredAnnualReturn        *float64           `json:"requiredAnnualReturn"`
	AlreadyOnTrack              bool               `json:"alreadyOnTrack"`
	MonthlySeries               []ProjectionPoint  `json:"monthlySeries"`
	Assumptions                 []GrowthAssumption `json:"assumptions"`
	MissingAssumptions          []string           `json:"missingAssumptions"`
	Warnings                    []string           `json:"warnings"`
	CalculationVersion          string             `json:"calculationVersion"`
}

// ComputeProjection builds the deterministic projection in explicit steps:
// collect per-holding assumptions, resolve their lookback windows, calculate
// the weighted growth rate and finally derive required savings and the
// month-by-month path. Each step reports problems through the result's
// warnings and missing-assumption list instead of short-circuiting silently.
func ComputeProjection(in ProjectionInput) (ProjectionResult, error) {
	mode := in.WindowMode
	if mode == "" {
		mode = WindowModePerHolding
	}
	res := newProjectionResult(in, mode)
	if err := validateProjectionInput(in, mode); err != nil {
		return res, err
	}

	historical := collectProjectionAssumptions(in, &res)
	applyAssumptionWindows(in, mode, &res, historical)
	if len(res.MissingAssumptions) > 0 {
		res.Valid = false
		res.Warnings = append(res.Warnings, missingHistoryWarning(mode, res.CommonHistory))
		return res, nil
	}
	if !applyDeterministicProjection(in, &res) {
		return res, nil
	}
	buildProjectionSeries(in, &res)
	res.Valid = true
	return res, nil
}

func newProjectionResult(in ProjectionInput, mode string) ProjectionResult {
	return ProjectionResult{
		Inputs: ProjectionInputs{
			InitialCapital: in.InitialCapital, MonthlyContribution: in.MonthlyContribution,
			TargetAmount: in.TargetAmount, Years: in.Years, LookbackYears: in.LookbackYears, WindowMode: mode,
		},
		MonthlySeries:      make([]ProjectionPoint, 0),
		Assumptions:        make([]GrowthAssumption, 0, len(in.Assets)),
		MissingAssumptions: make([]string, 0),
		Warnings:           make([]string, 0),
		CalculationVersion: CalculationVersion,
	}
}

func validateProjectionInput(in ProjectionInput, mode string) error {
	if in.BaseCurrency == "" {
		return errors.New("missing base currency")
	}
	if len(in.Assets) == 0 {
		return errors.New("portfolio has no holdings")
	}
	if in.Years <= 0 || in.Years > 80 {
		return errors.New("years must be between 1 and 80")
	}
	if in.LookbackYears < 0 || in.LookbackYears > 30 {
		return errors.New("lookback years must be between 0 and 30")
	}
	if !IsValidWindowMode(mode) {
		return errors.New("history window must be common or per_holding")
	}
	if in.InitialCapital < 0 || in.MonthlyContribution < 0 || in.TargetAmount < 0 {
		return errors.New("capital, contribution and target must not be negative")
	}
	return nil
}

type historicalAssumptionJob struct {
	idx  int
	id   string
	view *assetView
}

// collectProjectionAssumptions resolves overrides and cash immediately and
// queues the remaining holdings for historical CAGR calculation.
func collectProjectionAssumptions(in ProjectionInput, res *ProjectionResult) []historicalAssumptionJob {
	historical := make([]historicalAssumptionJob, 0, len(in.Assets))
	for _, a := range in.Assets {
		if a.Weight <= 0 {
			continue
		}
		ga := GrowthAssumption{
			InstrumentID: a.Instrument.ID, Symbol: a.Instrument.Symbol, Name: a.Instrument.Name,
			Kind: a.Instrument.Kind, Weight: a.Weight,
		}
		view := newAssetView(a, in.BaseCurrency)

		if override, hasOverride := in.Overrides[a.Instrument.ID]; hasOverride {
			if override <= -1 || math.IsNaN(override) || math.IsInf(override, 0) {
				ga.Warning = "manual assumption must be greater than -100%"
				ga.Source = "missing"
				res.MissingAssumptions = append(res.MissingAssumptions, a.Instrument.ID)
				res.Assumptions = append(res.Assumptions, ga)
				continue
			}
			v := override
			ga.CAGR = &v
			ga.Source = "manual"
			ga.Sufficient = true
			ga.Used = true
			ga.AvailableYears = availableHistoryYears(view)
			res.Assumptions = append(res.Assumptions, ga)
			continue
		}

		if a.Instrument.Kind == "cash" {
			zero := 0.0
			ga.CAGR = &zero
			ga.Source = "cash"
			ga.Sufficient = true
			ga.Used = true
			if in.LookbackYears > 0 {
				ga.AvailableYears = float64(in.LookbackYears)
			}
			res.Assumptions = append(res.Assumptions, ga)
			continue
		}

		idx := len(res.Assumptions)
		res.Assumptions = append(res.Assumptions, ga)
		historical = append(historical, historicalAssumptionJob{idx: idx, id: a.Instrument.ID, view: view})
	}
	return historical
}

func applyAssumptionWindows(in ProjectionInput, mode string, res *ProjectionResult, historical []historicalAssumptionJob) {
	if mode == WindowModeCommon && len(historical) > 0 {
		applyCommonWindowAssumptions(in, res, historical)
		return
	}
	applyPerHoldingAssumptions(in, res, historical)
}

// applyCommonWindowAssumptions requires every historical holding to share one
// date range and selects the requested trailing lookback from its end.
func applyCommonWindowAssumptions(in ProjectionInput, res *ProjectionResult, historical []historicalAssumptionJob) {
	views := make([]*assetView, 0, len(historical))
	for _, job := range historical {
		views = append(views, job.view)
	}
	win := resolveCommonWindow(views, in.LookbackYears)
	res.CommonHistory = &CommonHistoryInfo{
		StartDate: win.AvailableStart, EndDate: win.AvailableEnd, Years: win.AvailableYears,
		RequestedYears: in.LookbackYears, Sufficient: win.Sufficient,
	}
	if win.Sufficient {
		res.CommonHistory.AppliedStartDate = win.StartDate
		res.CommonHistory.AppliedEndDate = win.EndDate
		res.CommonHistory.AppliedYears = win.Years
	}
	for _, job := range historical {
		ga := &res.Assumptions[job.idx]
		ga.AvailableYears = availableHistoryYears(job.view)
		if !win.Sufficient {
			markMissingAssumption(res, ga, job.id, win.Reason)
			continue
		}
		startPrice, okStart := job.view.basePrice(win.StartDate)
		endPrice, okEnd := job.view.basePrice(win.EndDate)
		if !okStart || !okEnd || startPrice <= 0 || endPrice <= 0 {
			markMissingAssumption(res, ga, job.id, "missing start or end price in the common window")
			continue
		}
		cagr := math.Pow(endPrice/startPrice, 1/win.Years) - 1
		ga.CAGR = &cagr
		ga.Source = "historical"
		ga.Sufficient = true
		ga.Used = true
		ga.WindowStart = win.StartDate
		ga.WindowEnd = win.EndDate
		ga.WindowYears = win.Years
	}
}

// applyPerHoldingAssumptions lets each holding use its own history within the
// selected lookback, with the same tolerance as the common-window path.
func applyPerHoldingAssumptions(in ProjectionInput, res *ProjectionResult, historical []historicalAssumptionJob) {
	for _, job := range historical {
		ga := &res.Assumptions[job.idx]
		cagr, available, elapsed, startDate, endDate, ok, reason := historicalCAGR(job.view, in.LookbackYears)
		ga.AvailableYears = available
		if !ok {
			markMissingAssumption(res, ga, job.id, reason)
			continue
		}
		ga.Sufficient = true
		ga.Used = true
		ga.Source = "historical"
		ga.CAGR = &cagr
		ga.WindowStart = startDate
		ga.WindowEnd = endDate
		ga.WindowYears = elapsed
		if elapsed < float64(in.LookbackYears)-0.09 && in.LookbackYears > 0 {
			ga.Warning = fmt.Sprintf("Using %.1f years of available history.", elapsed)
		}
	}
}

func markMissingAssumption(res *ProjectionResult, ga *GrowthAssumption, instrumentID, reason string) {
	ga.Source = "missing"
	ga.Warning = reason
	res.MissingAssumptions = append(res.MissingAssumptions, instrumentID)
}

func missingHistoryWarning(mode string, common *CommonHistoryInfo) string {
	if mode == WindowModeCommon && common != nil && !common.Sufficient {
		return "The holdings do not share enough common history for this lookback. Shorten the lookback, use the longest common window, switch to per-holding history, or override the short-history holdings."
	}
	return "Some holdings lack the requested history. Shorten the lookback, enter a manual annual assumption, or remove the holding."
}

// applyDeterministicProjection calculates the weighted growth rate and the
// target metrics. It returns false when the assumption cannot be projected.
func applyDeterministicProjection(in ProjectionInput, res *ProjectionResult) bool {
	portfolioGrowth := 0.0
	for _, ga := range res.Assumptions {
		if ga.CAGR != nil {
			portfolioGrowth += ga.Weight * *ga.CAGR
		}
	}
	if portfolioGrowth <= -1 {
		res.Warnings = append(res.Warnings, "The combined growth assumption is -100% or lower; projection is not meaningful.")
		return false
	}
	g := portfolioGrowth
	res.PortfolioGrowth = &g

	rm := math.Pow(1+g, 1.0/12.0) - 1
	n := in.Years * 12
	res.ProjectedValue = futureValue(in.InitialCapital, in.MonthlyContribution, rm, n)
	res.Surplus = res.ProjectedValue - in.TargetAmount
	applyRequiredSavingsMetrics(in, res, rm, n)
	return true
}

func applyRequiredSavingsMetrics(in ProjectionInput, res *ProjectionResult, monthlyRate float64, months int) {
	if in.TargetAmount <= 0 {
		res.AlreadyOnTrack = true
		return
	}
	futureNoContrib := futureValue(in.InitialCapital, 0, monthlyRate, months)
	factor := annuityFactor(monthlyRate, months)
	required := 0.0
	if factor > 0 {
		required = (in.TargetAmount - futureNoContrib) / factor
	}
	if required < 0 {
		required = 0
	}
	res.RequiredMonthlyContribution = required
	res.AlreadyOnTrack = required <= 0

	if requiredReturn, ok := requiredAnnualReturn(in.InitialCapital, in.MonthlyContribution, in.TargetAmount, in.Years); ok {
		res.RequiredAnnualReturn = &requiredReturn
	} else {
		res.Warnings = append(res.Warnings, "No reasonable required return could be solved for this target.")
	}
}

func buildProjectionSeries(in ProjectionInput, res *ProjectionResult) {
	if res.PortfolioGrowth == nil {
		return
	}
	rm := math.Pow(1+*res.PortfolioGrowth, 1.0/12.0) - 1
	n := in.Years * 12
	for k := 0; k <= n; k++ {
		res.MonthlySeries = append(res.MonthlySeries, ProjectionPoint{
			Month: k, Label: projectionMonthLabel(k), Value: futureValue(in.InitialCapital, in.MonthlyContribution, rm, k),
		})
	}
}

// projectionMonthLabel returns the calendar label for month offset k from the
// current UTC month. Both the deterministic projection and the bootstrap
// simulation use it so their chart axes align.
func projectionMonthLabel(k int) string {
	now := time.Now().UTC()
	return time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, k, 0).Format("2006-01")
}

type commonWindowResolution struct {
	AvailableStart string
	AvailableEnd   string
	AvailableYears float64
	StartDate      string
	EndDate        string
	Years          float64
	RequestedYears int
	Sufficient     bool
	Reason         string
}

// resolveCommonWindow finds the longest date span shared by every supplied
// view and then selects the requested trailing lookback from its end. The
// common span must itself cover the requested lookback; shorter common history
// is reported as insufficient rather than silently used.
func resolveCommonWindow(views []*assetView, lookback int) commonWindowResolution {
	out := commonWindowResolution{RequestedYears: lookback}
	dates := commonDates(views, "", "")
	if len(dates) == 0 {
		out.Reason = "no common price history is available across the holdings"
		return out
	}
	first := dates[0]
	last := dates[len(dates)-1]
	firstT, _ := ParseDate(first)
	lastT, _ := ParseDate(last)
	out.AvailableStart, out.AvailableEnd = first, last
	out.AvailableYears = lastT.Sub(firstT).Hours() / 24 / 365.25

	startIdx := 0
	if lookback > 0 {
		target := lastT.AddDate(-lookback, 0, 0)
		startIdx = sort.SearchStrings(dates, FormatDate(target))
		if startIdx >= len(dates) {
			startIdx = len(dates) - 1
		}
	}
	start := dates[startIdx]
	startT, _ := ParseDate(start)
	elapsed := lastT.Sub(startT).Hours() / 24 / 365.25
	out.StartDate, out.EndDate, out.Years = start, last, elapsed

	if elapsed <= 0 {
		out.Reason = "common price history is too short"
		return out
	}
	if lookback > 0 && elapsed < float64(lookback)-0.09 {
		out.Reason = fmt.Sprintf("only %.1f years of common history are available; %d years requested", out.AvailableYears, lookback)
		return out
	}
	if lookback == 0 && elapsed < 1.0 {
		out.Reason = fmt.Sprintf("only %.1f years of common history are available; at least 1 year is required", out.AvailableYears)
		return out
	}
	out.Sufficient = true
	return out
}

func availableHistoryYears(v *assetView) float64 {
	if v.isCash {
		return 0
	}
	first, last := "", ""
	for _, b := range v.Bars {
		if _, ok := v.fx.rateOn(b.Date); !ok {
			continue
		}
		if _, ok := v.localPrice(b.Date); !ok {
			continue
		}
		if first == "" {
			first = b.Date
		}
		last = b.Date
	}
	if first == "" || last == "" {
		return 0
	}
	ft, _ := ParseDate(first)
	lt, _ := ParseDate(last)
	return lt.Sub(ft).Hours() / 24 / 365.25
}

// historicalCAGR computes the annualised total return in base currency over the
// requested lookback using a single holding's own history. lookback == 0 uses
// all available history.
func historicalCAGR(v *assetView, lookback int) (cagr, available, elapsed float64, startDate, endDate string, ok bool, reason string) {
	if len(v.Bars) == 0 {
		return 0, 0, 0, "", "", false, "no price history is available"
	}
	lastBar := v.Bars[len(v.Bars)-1]
	lastDate, err := ParseDate(lastBar.Date)
	if err != nil {
		return 0, 0, 0, "", "", false, "invalid price history dates"
	}

	// Find the first bar from which both a price and an FX conversion exist.
	firstUsable := -1
	for i := range v.Bars {
		if _, has := v.basePrice(v.Bars[i].Date); has {
			firstUsable = i
			break
		}
	}
	if firstUsable < 0 {
		return 0, 0, 0, "", "", false, "no price and FX history overlap"
	}
	firstUsableDate, _ := ParseDate(v.Bars[firstUsable].Date)
	available = lastDate.Sub(firstUsableDate).Hours() / 24 / 365.25

	startIdx := firstUsable
	if lookback > 0 {
		target := lastDate.AddDate(-lookback, 0, 0)
		startIdx = len(v.Bars)
		for i := firstUsable; i < len(v.Bars); i++ {
			d, err := ParseDate(v.Bars[i].Date)
			if err == nil && !d.Before(target) {
				if _, has := v.basePrice(v.Bars[i].Date); has {
					startIdx = i
					break
				}
			}
		}
		if startIdx >= len(v.Bars) {
			return 0, available, 0, "", "", false, fmt.Sprintf("no usable prices within the last %d years", lookback)
		}
	}
	startBar := v.Bars[startIdx]
	startT, _ := ParseDate(startBar.Date)
	elapsed = lastDate.Sub(startT).Hours() / 24 / 365.25
	startDate, endDate = startBar.Date, lastBar.Date
	if elapsed <= 0 {
		return 0, available, 0, startDate, endDate, false, "price history is too short"
	}
	if lookback > 0 && elapsed < float64(lookback)-0.09 {
		return 0, available, elapsed, startDate, endDate, false, fmt.Sprintf("only %.1f years of history available; %d years requested", available, lookback)
	}
	if lookback == 0 && elapsed < 1.0 {
		return 0, available, elapsed, startDate, endDate, false, "less than one year of history available"
	}
	startPrice, ok1 := v.basePrice(startBar.Date)
	endPrice, ok2 := v.basePrice(lastBar.Date)
	if !ok1 || !ok2 || startPrice <= 0 || endPrice <= 0 {
		return 0, available, elapsed, startDate, endDate, false, "missing start or end price"
	}
	cagr = math.Pow(endPrice/startPrice, 1/elapsed) - 1
	return cagr, available, elapsed, startDate, endDate, true, ""
}

func annuityFactor(rm float64, n int) float64 {
	if n <= 0 {
		return 0
	}
	if math.Abs(rm) < 1e-12 {
		return float64(n)
	}
	return (math.Pow(1+rm, float64(n)) - 1) / rm
}

func futureValue(initial, monthly, rm float64, months int) float64 {
	if months <= 0 {
		return initial
	}
	if math.Abs(rm) < 1e-12 {
		return initial + monthly*float64(months)
	}
	growth := math.Pow(1+rm, float64(months))
	return initial*growth + monthly*(growth-1)/rm
}

func requiredAnnualReturn(initial, monthly, target float64, years int) (float64, bool) {
	if target <= 0 || years <= 0 {
		return 0, false
	}
	n := years * 12
	f := func(annual float64) float64 {
		rm := math.Pow(1+annual, 1.0/12.0) - 1
		return futureValue(initial, monthly, rm, n) - target
	}
	low, high := -0.99, 5.0
	fl, fh := f(low), f(high)
	if fl > 0 {
		return low, true
	}
	if fh < 0 {
		return 0, false
	}
	for i := 0; i < 120; i++ {
		mid := (low + high) / 2
		fm := f(mid)
		if fm >= 0 {
			high = mid
		} else {
			low = mid
		}
	}
	return (low + high) / 2, true
}
