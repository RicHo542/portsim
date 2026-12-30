package analytics

import (
	"errors"
	"fmt"
	"hash/fnv"
	"math"
	"sort"
	"strings"
	"time"

	"portsim/api/internal/model"
)

const (
	DefaultSimulationPaths       = 5000
	DefaultSimulationBlockMonths = 12
	DefaultRebalanceEveryMonths  = 12
	MinimumSimulationMonths      = 12
	HistogramBinCount            = 40
)

type OutcomeSimulationInput struct {
	Assets               []AssetSeries
	BaseCurrency         string
	LookbackYears        int
	InitialCapital       float64
	MonthlyContribution  float64
	TargetAmount         float64
	Years                int
	Paths                int // 0 uses DefaultSimulationPaths
	BlockMonths          int // 0 uses 12-month blocks, falling back to single months when history is short
	RebalanceEveryMonths int // 0 uses DefaultRebalanceEveryMonths
}

type OutcomeSimulationInputs struct {
	InitialCapital       float64 `json:"initialCapital"`
	MonthlyContribution  float64 `json:"monthlyContribution"`
	TargetAmount         float64 `json:"targetAmount"`
	Years                int     `json:"years"`
	LookbackYears        int     `json:"lookbackYears"`
	Paths                int     `json:"paths"`
	BlockMonths          int     `json:"blockMonths"`
	RebalanceEveryMonths int     `json:"rebalanceEveryMonths"`
}

type OutcomeSimulationWindow struct {
	StartDate string  `json:"startDate"`
	EndDate   string  `json:"endDate"`
	Years     float64 `json:"years"`
	Months    int     `json:"months"`
}

type OutcomePercentilePoint struct {
	Month int     `json:"month"`
	Label string  `json:"label"`
	P10   float64 `json:"p10"`
	P25   float64 `json:"p25"`
	P50   float64 `json:"p50"`
	P75   float64 `json:"p75"`
	P90   float64 `json:"p90"`
}

type OutcomeHistogramBin struct {
	From  float64 `json:"from"`
	To    float64 `json:"to"`
	Count int     `json:"count"`
}

type OutcomeTerminalStats struct {
	P10 float64 `json:"p10"`
	P25 float64 `json:"p25"`
	P50 float64 `json:"p50"`
	P75 float64 `json:"p75"`
	P90 float64 `json:"p90"`
	Min float64 `json:"min"`
	Max float64 `json:"max"`
}

type OutcomeSimulationResult struct {
	Available           bool                     `json:"available"`
	Reason              string                   `json:"reason,omitempty"`
	Inputs              OutcomeSimulationInputs  `json:"inputs"`
	Window              *OutcomeSimulationWindow `json:"window,omitempty"`
	Monthly             []OutcomePercentilePoint `json:"monthly"`
	Histogram           []OutcomeHistogramBin    `json:"histogram"`
	Terminal            *OutcomeTerminalStats    `json:"terminal,omitempty"`
	TargetProbability   *float64                 `json:"targetProbability"`
	SingleMonthFallback bool                     `json:"singleMonthFallback"`
	Warnings            []string                 `json:"warnings"`
	CalculationVersion  string                   `json:"calculationVersion"`
}

type simulationRow struct {
	month   string
	endDate string
	returns []float64
}

type splitMix64 struct {
	state uint64
}

func (r *splitMix64) next() uint64 {
	r.state += 0x9E3779B97F4A7C15
	z := r.state
	z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9
	z = (z ^ (z >> 27)) * 0x94D049BB133111EB
	return z ^ (z >> 31)
}

func (r *splitMix64) intn(n int) int {
	if n <= 1 {
		return 0
	}
	return int(r.next() % uint64(n))
}

func percentileSorted(sorted []float64, p float64) float64 {
	if len(sorted) == 0 {
		return 0
	}
	if p <= 0 {
		return sorted[0]
	}
	if p >= 1 {
		return sorted[len(sorted)-1]
	}
	pos := p * float64(len(sorted)-1)
	lo := int(math.Floor(pos))
	hi := int(math.Ceil(pos))
	if lo == hi {
		return sorted[lo]
	}
	frac := pos - float64(lo)
	return sorted[lo]*(1-frac) + sorted[hi]*frac
}

func monthKeyEndDate(key string) string {
	t, err := time.Parse("2006-01", key)
	if err != nil {
		return ""
	}
	return t.AddDate(0, 1, 0).AddDate(0, 0, -1).Format("2006-01-02")
}

func previousMonthKey(key string) string {
	t, err := time.Parse("2006-01", key)
	if err != nil {
		return ""
	}
	return t.AddDate(0, -1, 0).Format("2006-01")
}

// monthlyBaseValues maps each YYYY-MM month to the last usable month-end base
// currency price observed in that month.
func monthlyBaseValues(a AssetSeries, base string) map[string]float64 {
	out := map[string]float64{}
	if a.Instrument.Kind == "cash" {
		return out
	}
	view := newAssetView(a, base)
	bars := append([]model.Bar(nil), a.Bars...)
	sort.Slice(bars, func(i, j int) bool { return bars[i].Date < bars[j].Date })
	for _, b := range bars {
		if len(b.Date) < 7 {
			continue
		}
		p, ok := view.basePrice(b.Date)
		if !ok || p <= 0 {
			continue
		}
		out[b.Date[:7]] = p
	}
	return out
}

func simulationSeed(assets []AssetSeries, windowStart, windowEnd, base string, block int) uint64 {
	ids := make([]string, 0, len(assets))
	for _, a := range assets {
		ids = append(ids, a.Instrument.ID)
	}
	sort.Strings(ids)
	h := fnv.New64a()
	for _, part := range []string{base, strings.Join(ids, ","), windowStart, windowEnd, fmt.Sprintf("%d", block)} {
		_, _ = h.Write([]byte(part))
		_, _ = h.Write([]byte{0})
	}
	return h.Sum64()
}

// ComputeOutcomeSimulation runs a joint historical block bootstrap. Each simulated
// path is a complete sequence of months; when a historical month is drawn every
// holding receives its own actual return from that same month. Paths are
// independent of contributions, capital and horizon, so moving what-if sliders
// reuses the same sampled return sequences.
//
// The calculation is split into explicit stages: validate inputs, pick the
// common window, build the joint monthly return table, simulate paths, then
// summarise percentiles and the terminal distribution.
func ComputeOutcomeSimulation(in OutcomeSimulationInput) (OutcomeSimulationResult, error) {
	paths := in.Paths
	if paths <= 0 {
		paths = DefaultSimulationPaths
	}
	rebalanceEvery := in.RebalanceEveryMonths
	if rebalanceEvery <= 0 {
		rebalanceEvery = DefaultRebalanceEveryMonths
	}
	res := newOutcomeSimulationResult(in, paths, rebalanceEvery)
	if err := validateOutcomeSimulationInput(in, paths); err != nil {
		return res, err
	}

	assets, weights, err := normaliseSimulationAssets(in.Assets)
	if err != nil {
		return res, err
	}
	marketViews := simulationMarketViews(assets, in.BaseCurrency)
	if len(marketViews) == 0 {
		res.Reason = "Range of outcomes needs at least one market holding with price history. A cash-only plan is deterministic."
		return res, nil
	}
	window := resolveCommonWindow(marketViews, in.LookbackYears)
	if !window.Sufficient {
		res.Reason = commonHistoryUnavailableReason(window, in.LookbackYears)
		return res, nil
	}
	rows := buildSimulationRows(assets, in.BaseCurrency, window)
	res.Window = &OutcomeSimulationWindow{
		StartDate: window.StartDate, EndDate: window.EndDate, Years: window.Years, Months: len(rows),
	}
	if len(rows) < MinimumSimulationMonths {
		res.Reason = fmt.Sprintf("At least %d common monthly returns are needed to simulate a range of outcomes; only %d are available.", MinimumSimulationMonths, len(rows))
		return res, nil
	}

	block, fallback := chooseSimulationBlock(in.BlockMonths, len(rows))
	res.Inputs.BlockMonths = block
	res.SingleMonthFallback = fallback
	if fallback {
		res.Warnings = append(res.Warnings,
			fmt.Sprintf("Only %d common monthly returns are available, so simulation samples individual months instead of 12-month blocks.", len(rows)))
	}

	monthCount := in.Years * 12
	matrix := simulateBootstrapPaths(assets, weights, rows, window, in, block, rebalanceEvery, monthCount, paths)
	summariseSimulationPaths(&res, matrix, monthCount)
	return res, nil
}

func newOutcomeSimulationResult(in OutcomeSimulationInput, paths, rebalanceEvery int) OutcomeSimulationResult {
	return OutcomeSimulationResult{
		Inputs: OutcomeSimulationInputs{
			InitialCapital: in.InitialCapital, MonthlyContribution: in.MonthlyContribution,
			TargetAmount: in.TargetAmount, Years: in.Years, LookbackYears: in.LookbackYears,
			Paths: paths, RebalanceEveryMonths: rebalanceEvery,
		},
		Monthly:            make([]OutcomePercentilePoint, 0),
		Histogram:          make([]OutcomeHistogramBin, 0),
		Warnings:           make([]string, 0),
		CalculationVersion: CalculationVersion,
	}
}

func validateOutcomeSimulationInput(in OutcomeSimulationInput, paths int) error {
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
	if in.InitialCapital < 0 || in.MonthlyContribution < 0 || in.TargetAmount < 0 {
		return errors.New("capital, contribution and target must not be negative")
	}
	if paths > 100000 {
		return errors.New("paths must be at most 100000")
	}
	if in.BlockMonths < 0 {
		return errors.New("block months must not be negative")
	}
	return nil
}

// normaliseSimulationAssets drops zero-weight entries and normalises the
// remaining weights to sum to one for contribution and rebalancing maths.
func normaliseSimulationAssets(input []AssetSeries) ([]AssetSeries, []float64, error) {
	assets := make([]AssetSeries, 0, len(input))
	weights := make([]float64, 0, len(input))
	weightSum := 0.0
	for _, a := range input {
		if a.Weight <= 0 {
			continue
		}
		assets = append(assets, a)
		weights = append(weights, a.Weight)
		weightSum += a.Weight
	}
	if len(assets) == 0 || weightSum <= 0 {
		return nil, nil, errors.New("portfolio has no holdings")
	}
	for i := range weights {
		weights[i] /= weightSum
	}
	return assets, weights, nil
}

func simulationMarketViews(assets []AssetSeries, baseCurrency string) []*assetView {
	views := make([]*assetView, 0, len(assets))
	for _, a := range assets {
		if a.Instrument.Kind == "cash" {
			continue
		}
		views = append(views, newAssetView(a, baseCurrency))
	}
	return views
}

func commonHistoryUnavailableReason(window commonWindowResolution, lookback int) string {
	if window.AvailableYears <= 0 {
		return "No common price history is available across all holdings."
	}
	if lookback == 0 {
		return fmt.Sprintf("Only %.1f years of common history are available across all holdings; at least 1 year is needed for a range of outcomes.", window.AvailableYears)
	}
	return fmt.Sprintf("Only %.1f years of common history are available across all holdings; %d years are needed for this lookback.", window.AvailableYears, lookback)
}

// buildSimulationRows creates one row per common monthly return inside the
// selected window. Every row holds the actual return of every holding for
// that same calendar month; cash is zero in the base currency.
func buildSimulationRows(assets []AssetSeries, baseCurrency string, window commonWindowResolution) []simulationRow {
	monthlyMaps := make([]map[string]float64, len(assets))
	var commonMonths []string
	for i, a := range assets {
		if a.Instrument.Kind == "cash" {
			monthlyMaps[i] = map[string]float64{}
			continue
		}
		monthlyMaps[i] = monthlyBaseValues(a, baseCurrency)
		keys := make([]string, 0, len(monthlyMaps[i]))
		for k := range monthlyMaps[i] {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		commonMonths = intersectMonthKeys(commonMonths, keys, monthlyMaps[i])
	}

	rows := make([]simulationRow, 0, len(commonMonths))
	for _, key := range commonMonths {
		if row, ok := buildSimulationRow(key, assets, monthlyMaps, window); ok {
			rows = append(rows, row)
		}
	}
	return rows
}

// intersectMonthKeys intersects the running common-month list with one asset's
// map. A nil running list means this is the first market asset.
func intersectMonthKeys(common []string, keys []string, assetMonths map[string]float64) []string {
	if common == nil {
		return keys
	}
	next := make([]string, 0, len(common))
	for _, k := range common {
		if _, ok := assetMonths[k]; ok {
			next = append(next, k)
		}
	}
	return next
}

func buildSimulationRow(key string, assets []AssetSeries, monthlyMaps []map[string]float64, window commonWindowResolution) (simulationRow, bool) {
	endDate := monthKeyEndDate(key)
	// A monthly row earns its return between the previous month-end and this
	// month-end. Include it only when that return ends after the window starts,
	// so a 3Y lookback contributes 36 monthly rows rather than 37.
	if endDate == "" || endDate <= window.StartDate || endDate > window.EndDate {
		return simulationRow{}, false
	}
	prevKey := previousMonthKey(key)
	returns := make([]float64, len(assets))
	for i, a := range assets {
		if a.Instrument.Kind == "cash" {
			returns[i] = 0
			continue
		}
		cur, hasCur := monthlyMaps[i][key]
		prev, hasPrev := monthlyMaps[i][prevKey]
		if !hasCur || !hasPrev || prev <= 0 {
			return simulationRow{}, false
		}
		returns[i] = cur/prev - 1
	}
	return simulationRow{month: key, endDate: endDate, returns: returns}, true
}

// chooseSimulationBlock uses requested blocks when given; otherwise it prefers
// 12-month blocks once at least 24 monthly returns exist and falls back to
// single-month draws for shorter histories.
func chooseSimulationBlock(requested, rowCount int) (block int, singleMonthFallback bool) {
	if requested > 0 {
		if requested > rowCount {
			return rowCount, false
		}
		return requested, false
	}
	if rowCount >= 2*DefaultSimulationBlockMonths {
		return DefaultSimulationBlockMonths, false
	}
	return 1, true
}

// simulateBootstrapPaths produces one value per month per path. Paths are
// seeded individually and depend only on history, so the same path prefixes
// are reused when capital, contributions or horizon change.
func simulateBootstrapPaths(
	assets []AssetSeries,
	weights []float64,
	rows []simulationRow,
	window commonWindowResolution,
	in OutcomeSimulationInput,
	block, rebalanceEvery, monthCount, paths int,
) [][]float64 {
	matrix := make([][]float64, monthCount+1)
	for m := range matrix {
		matrix[m] = make([]float64, paths)
	}
	seed := simulationSeed(assets, window.StartDate, window.EndDate, in.BaseCurrency, block)
	blockStarts := len(rows) - block + 1
	if blockStarts < 1 {
		blockStarts = 1
	}
	cur := make([]float64, len(assets))
	for p := 0; p < paths; p++ {
		runBootstrapPath(cur, weights, rows, in, block, rebalanceEvery, monthCount, blockStarts, seed+uint64(p+1)*0x9E3779B97F4A7C15, matrix, p)
	}
	return matrix
}

func runBootstrapPath(
	cur, weights []float64,
	rows []simulationRow,
	in OutcomeSimulationInput,
	block, rebalanceEvery, monthCount, blockStarts int,
	seed uint64,
	matrix [][]float64,
	pathIndex int,
) {
	rng := splitMix64{state: seed}
	for i := range cur {
		cur[i] = in.InitialCapital * weights[i]
	}
	total := in.InitialCapital
	matrix[0][pathIndex] = total
	blockStart := 0
	for m := 1; m <= monthCount; m++ {
		if (m-1)%block == 0 {
			blockStart = rng.intn(blockStarts)
		}
		row := rows[blockStart+(m-1)%block]
		total = 0
		for i := range cur {
			cur[i] *= 1 + row.returns[i]
			total += cur[i]
		}
		if in.MonthlyContribution > 0 {
			for i := range cur {
				cur[i] += in.MonthlyContribution * weights[i]
			}
			total += in.MonthlyContribution
		}
		if rebalanceEvery > 0 && m%rebalanceEvery == 0 {
			for i := range cur {
				cur[i] = total * weights[i]
			}
		}
		matrix[m][pathIndex] = total
	}
}

// summariseSimulationPaths sorts each month's values and turns them into
// monthly percentile points, terminal percentiles, target probability and the
// ending-value histogram.
func summariseSimulationPaths(res *OutcomeSimulationResult, matrix [][]float64, monthCount int) {
	res.Monthly = make([]OutcomePercentilePoint, 0, monthCount+1)
	for m := 0; m <= monthCount; m++ {
		sort.Float64s(matrix[m])
		res.Monthly = append(res.Monthly, OutcomePercentilePoint{
			Month: m, Label: projectionMonthLabel(m),
			P10: percentileSorted(matrix[m], 0.10), P25: percentileSorted(matrix[m], 0.25),
			P50: percentileSorted(matrix[m], 0.50), P75: percentileSorted(matrix[m], 0.75),
			P90: percentileSorted(matrix[m], 0.90),
		})
	}
	final := matrix[monthCount]
	terminal := OutcomeTerminalStats{
		P10: percentileSorted(final, 0.10), P25: percentileSorted(final, 0.25),
		P50: percentileSorted(final, 0.50), P75: percentileSorted(final, 0.75), P90: percentileSorted(final, 0.90),
		Min: final[0], Max: final[len(final)-1],
	}
	res.Terminal = &terminal
	if res.Inputs.TargetAmount > 0 {
		idx := sort.SearchFloat64s(final, res.Inputs.TargetAmount)
		prob := float64(len(final)-idx) / float64(len(final))
		res.TargetProbability = &prob
	}
	res.Histogram = buildHistogram(final)
	res.Available = true
}

func buildHistogram(sorted []float64) []OutcomeHistogramBin {
	if len(sorted) == 0 {
		return []OutcomeHistogramBin{}
	}
	minV, maxV := sorted[0], sorted[len(sorted)-1]
	if maxV <= minV {
		// Degenerate distribution (for example a constant return): one bin.
		span := math.Max(1, math.Abs(maxV)*1e-6)
		return []OutcomeHistogramBin{{From: minV, To: minV + span, Count: len(sorted)}}
	}
	width := (maxV - minV) / float64(HistogramBinCount)
	bins := make([]OutcomeHistogramBin, HistogramBinCount)
	for i := range bins {
		bins[i] = OutcomeHistogramBin{From: minV + float64(i)*width, To: minV + float64(i+1)*width}
	}
	for _, v := range sorted {
		idx := int((v - minV) / width)
		if idx < 0 {
			idx = 0
		}
		if idx >= HistogramBinCount {
			idx = HistogramBinCount - 1
		}
		bins[idx].Count++
	}
	return bins
}
