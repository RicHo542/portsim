package analytics

import (
	"errors"
	"math"
	"sort"

	"portsim/api/internal/model"
)

// HoldingOverviewInput bundles a single holding with the assumption that the
// projection engine applied to it. The service computes the projection first so
// the overview's applied window exactly matches the Savings target preview.
type HoldingOverviewInput struct {
	Asset        AssetSeries
	BaseCurrency string
	WindowMode   string
	Assumption   GrowthAssumption
}

type GrowthPoint struct {
	Date  string  `json:"date"`
	Value float64 `json:"value"`
}

type HoldingHistoryStats struct {
	StartDate    string   `json:"startDate"`
	EndDate      string   `json:"endDate"`
	Years        float64  `json:"years"`
	CAGR         *float64 `json:"cagr"`
	MaxDrawdown  float64  `json:"maxDrawdown"`
	Observations int      `json:"observations"`
}

type YearlyHoldingStats struct {
	Returns           []AnnualReturn `json:"returns"`
	Average           float64        `json:"average"`
	BestYear          int            `json:"bestYear"`
	BestYearReturn    float64        `json:"bestYearReturn"`
	WorstYear         int            `json:"worstYear"`
	WorstYearReturn   float64        `json:"worstYearReturn"`
	PositiveYears     int            `json:"positiveYears"`
	TotalYears        int            `json:"totalYears"`
	PositiveYearShare float64        `json:"positiveYearShare"`
}

// MonthlyReturnBin is one equal-width bucket in the distribution of a
// holding's monthly total returns.
type MonthlyReturnBin struct {
	From  float64 `json:"from"`
	To    float64 `json:"to"`
	Count int     `json:"count"`
}

type MonthlyHoldingStats struct {
	Average            float64            `json:"average"`
	BestMonth          float64            `json:"bestMonth"`
	BestMonthLabel     string             `json:"bestMonthLabel"`
	WorstMonth         float64            `json:"worstMonth"`
	WorstMonthLabel    string             `json:"worstMonthLabel"`
	PositiveMonths     int                `json:"positiveMonths"`
	TotalMonths        int                `json:"totalMonths"`
	PositiveMonthShare float64            `json:"positiveMonthShare"`
	Volatility         float64            `json:"volatility"`
	StartMonth         string             `json:"startMonth"`
	EndMonth           string             `json:"endMonth"`
	Histogram          []MonthlyReturnBin `json:"histogram"`
}

type HoldingAppliedAssumption struct {
	Source         string   `json:"source"`
	CAGR           *float64 `json:"cagr"`
	WindowStart    string   `json:"windowStart,omitempty"`
	WindowEnd      string   `json:"windowEnd,omitempty"`
	WindowYears    float64  `json:"windowYears,omitempty"`
	AvailableYears float64  `json:"availableYears"`
	WindowMode     string   `json:"windowMode,omitempty"`
	Warning        string   `json:"warning,omitempty"`
}

// HoldingOverview contains full-history statistics for a single position, the
// growth-of-10,000 series and the assumption actually used by the projection.
type HoldingOverview struct {
	InstrumentID       string                   `json:"instrumentId"`
	Symbol             string                   `json:"symbol"`
	Name               string                   `json:"name"`
	Kind               string                   `json:"kind"`
	Currency           string                   `json:"currency"`
	BaseCurrency       string                   `json:"baseCurrency"`
	FullHistory        HoldingHistoryStats      `json:"fullHistory"`
	Growth             []GrowthPoint            `json:"growth"`
	Yearly             YearlyHoldingStats       `json:"yearly"`
	Monthly            MonthlyHoldingStats      `json:"monthly"`
	Applied            HoldingAppliedAssumption `json:"applied"`
	Warnings           []string                 `json:"warnings"`
	CalculationVersion string                   `json:"calculationVersion"`
}

func ComputeHoldingOverview(in HoldingOverviewInput) (HoldingOverview, error) {
	res := newHoldingOverviewResult(in)
	if in.BaseCurrency == "" {
		return res, errors.New("missing base currency")
	}
	if in.Asset.Instrument.ID == "" {
		return res, errors.New("missing instrument")
	}
	res.Applied = appliedAssumptionFrom(in)
	if in.Asset.Instrument.Kind == "cash" {
		return res, nil
	}

	dates, prices := usableHoldingPrices(in.Asset, in.BaseCurrency)
	if len(dates) == 0 {
		res.Warnings = append(res.Warnings, "No usable price and FX history is available for this position.")
		return res, nil
	}
	res.Growth = growthOfTenThousand(dates, prices)
	res.FullHistory = summariseHoldingHistory(dates, prices)
	res.Yearly = summariseHoldingYears(dates, prices)
	res.Monthly = summariseHoldingMonths(dates, prices)
	return res, nil
}

func newHoldingOverviewResult(in HoldingOverviewInput) HoldingOverview {
	return HoldingOverview{
		InstrumentID: in.Asset.Instrument.ID, Symbol: in.Asset.Instrument.Symbol, Name: in.Asset.Instrument.Name,
		Kind: in.Asset.Instrument.Kind, Currency: in.Asset.Instrument.Currency, BaseCurrency: in.BaseCurrency,
		Growth:             make([]GrowthPoint, 0),
		Yearly:             YearlyHoldingStats{Returns: make([]AnnualReturn, 0)},
		Monthly:            MonthlyHoldingStats{Histogram: make([]MonthlyReturnBin, 0)},
		Warnings:           make([]string, 0),
		CalculationVersion: CalculationVersion,
	}
}

func appliedAssumptionFrom(in HoldingOverviewInput) HoldingAppliedAssumption {
	return HoldingAppliedAssumption{
		Source: in.Assumption.Source, CAGR: in.Assumption.CAGR,
		WindowStart: in.Assumption.WindowStart, WindowEnd: in.Assumption.WindowEnd, WindowYears: in.Assumption.WindowYears,
		AvailableYears: in.Assumption.AvailableYears, WindowMode: in.WindowMode, Warning: in.Assumption.Warning,
	}
}

// usableHoldingPrices returns sorted dates and base-currency total-return
// prices where both the local adjusted close and an FX rate exist.
func usableHoldingPrices(asset AssetSeries, baseCurrency string) ([]string, []float64) {
	view := newAssetView(asset, baseCurrency)
	bars := append([]model.Bar(nil), asset.Bars...)
	sort.Slice(bars, func(i, j int) bool { return bars[i].Date < bars[j].Date })

	dates := make([]string, 0, len(bars))
	prices := make([]float64, 0, len(bars))
	for _, b := range bars {
		p, ok := view.basePrice(b.Date)
		if !ok || p <= 0 {
			continue
		}
		if len(dates) > 0 && dates[len(dates)-1] == b.Date {
			prices[len(prices)-1] = p
			continue
		}
		dates = append(dates, b.Date)
		prices = append(prices, p)
	}
	return dates, prices
}

func growthOfTenThousand(dates []string, prices []float64) []GrowthPoint {
	base := prices[0]
	growth := make([]GrowthPoint, len(dates))
	for i := range dates {
		growth[i] = GrowthPoint{Date: dates[i], Value: 10000 * prices[i] / base}
	}
	return growth
}

func summariseHoldingHistory(dates []string, prices []float64) HoldingHistoryStats {
	stats := HoldingHistoryStats{
		StartDate: dates[0], EndDate: dates[len(dates)-1], Observations: len(dates),
	}
	base := prices[0]
	if len(dates) > 1 {
		startT, _ := ParseDate(dates[0])
		endT, _ := ParseDate(dates[len(dates)-1])
		stats.Years = endT.Sub(startT).Hours() / 24 / 365.25
		if stats.Years > 0 && base > 0 && prices[len(prices)-1] > 0 {
			cagr := math.Pow(prices[len(prices)-1]/base, 1/stats.Years) - 1
			stats.CAGR = &cagr
		}
	}
	peak := prices[0]
	maxDrawdown := 0.0
	for _, p := range prices {
		if p > peak {
			peak = p
		}
		if peak > 0 {
			if dd := p/peak - 1; dd < maxDrawdown {
				maxDrawdown = dd
			}
		}
	}
	stats.MaxDrawdown = maxDrawdown
	return stats
}

// summariseHoldingYears uses the same calendar-year helper as the Performance
// tab: each year's last observation versus the prior year end.
func summariseHoldingYears(dates []string, prices []float64) YearlyHoldingStats {
	yearly := YearlyHoldingStats{Returns: annualReturns(dates, prices)}
	yearly.TotalYears = len(yearly.Returns)
	if yearly.TotalYears == 0 {
		return yearly
	}
	sum := 0.0
	first := true
	for _, ar := range yearly.Returns {
		sum += ar.Return
		if ar.Return > 0 {
			yearly.PositiveYears++
		}
		if first || ar.Return > yearly.BestYearReturn {
			yearly.BestYear, yearly.BestYearReturn = ar.Year, ar.Return
		}
		if first || ar.Return < yearly.WorstYearReturn {
			yearly.WorstYear, yearly.WorstYearReturn = ar.Year, ar.Return
		}
		first = false
	}
	yearly.Average = sum / float64(yearly.TotalYears)
	yearly.PositiveYearShare = float64(yearly.PositiveYears) / float64(yearly.TotalYears)
	return yearly
}

// summariseHoldingMonths converts daily values to month-end observations and
// derives return statistics from the month-over-month changes.
func summariseHoldingMonths(dates []string, prices []float64) MonthlyHoldingStats {
	monthKeys, monthValues := monthEndValues(dates, prices)
	if len(monthKeys) == 0 {
		return MonthlyHoldingStats{Histogram: make([]MonthlyReturnBin, 0)}
	}
	monthly := MonthlyHoldingStats{
		StartMonth: monthKeys[0], EndMonth: monthKeys[len(monthKeys)-1],
		Histogram: make([]MonthlyReturnBin, 0),
	}
	if len(monthKeys) <= 1 {
		return monthly
	}
	rets, labels := monthlyReturns(monthKeys, monthValues)
	monthly.Histogram = monthlyReturnHistogram(rets)
	monthly.TotalMonths = len(rets)
	if len(rets) == 0 {
		return monthly
	}
	stats := returnMoments(rets)
	monthly.Average = stats.mean
	monthly.BestMonth, monthly.BestMonthLabel = stats.best, labels[stats.bestIndex]
	monthly.WorstMonth, monthly.WorstMonthLabel = stats.worst, labels[stats.worstIndex]
	monthly.PositiveMonths = stats.positive
	monthly.PositiveMonthShare = float64(stats.positive) / float64(len(rets))
	if len(rets) > 1 {
		monthly.Volatility = stats.volatility * math.Sqrt(12)
	}
	return monthly
}

func monthEndValues(dates []string, prices []float64) ([]string, map[string]float64) {
	monthKeys := make([]string, 0)
	monthValues := map[string]float64{}
	for i, d := range dates {
		if len(d) < 7 {
			continue
		}
		key := d[:7]
		if _, exists := monthValues[key]; !exists {
			monthKeys = append(monthKeys, key)
		}
		monthValues[key] = prices[i]
	}
	sort.Strings(monthKeys)
	return monthKeys, monthValues
}

func monthlyReturns(monthKeys []string, monthValues map[string]float64) ([]float64, []string) {
	rets := make([]float64, 0, len(monthKeys)-1)
	labels := make([]string, 0, len(monthKeys)-1)
	for i := 1; i < len(monthKeys); i++ {
		prev := monthValues[monthKeys[i-1]]
		cur := monthValues[monthKeys[i]]
		if prev <= 0 {
			continue
		}
		rets = append(rets, cur/prev-1)
		labels = append(labels, monthKeys[i])
	}
	return rets, labels
}

type returnSummary struct {
	mean, best, worst     float64
	bestIndex, worstIndex int
	positive              int
	volatility            float64
}

func returnMoments(returns []float64) returnSummary {
	summary := returnSummary{bestIndex: 0, worstIndex: 0}
	sum := 0.0
	for i, r := range returns {
		sum += r
		if r > 0 {
			summary.positive++
		}
		if i == 0 || r > summary.best {
			summary.best, summary.bestIndex = r, i
		}
		if i == 0 || r < summary.worst {
			summary.worst, summary.worstIndex = r, i
		}
	}
	summary.mean = sum / float64(len(returns))
	if len(returns) > 1 {
		variance := 0.0
		for _, r := range returns {
			difference := r - summary.mean
			variance += difference * difference
		}
		variance /= float64(len(returns) - 1)
		summary.volatility = math.Sqrt(variance)
	}
	return summary
}

// monthlyReturnHistogram builds a compact equal-width distribution for the
// monthly statistics card. The bin count grows with the square root of the
// observation count, clamped to 8–18 so short and long histories both read
// clearly. Counts always sum to len(returns).
func monthlyReturnHistogram(returns []float64) []MonthlyReturnBin {
	if len(returns) == 0 {
		return []MonthlyReturnBin{}
	}
	minV, maxV := returns[0], returns[0]
	for _, r := range returns[1:] {
		if r < minV {
			minV = r
		}
		if r > maxV {
			maxV = r
		}
	}
	if maxV <= minV {
		span := math.Max(1e-9, math.Abs(maxV)*1e-6)
		return []MonthlyReturnBin{{From: minV, To: minV + span, Count: len(returns)}}
	}
	binCount := int(math.Ceil(math.Sqrt(float64(len(returns)))))
	if binCount < 8 {
		binCount = 8
	}
	if binCount > 18 {
		binCount = 18
	}
	width := (maxV - minV) / float64(binCount)
	bins := make([]MonthlyReturnBin, binCount)
	for i := range bins {
		bins[i] = MonthlyReturnBin{From: minV + float64(i)*width, To: minV + float64(i+1)*width}
	}
	for _, r := range returns {
		idx := int((r - minV) / width)
		if idx < 0 {
			idx = 0
		}
		if idx >= binCount {
			idx = binCount - 1
		}
		bins[idx].Count++
	}
	return bins
}
