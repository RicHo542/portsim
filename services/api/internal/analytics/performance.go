package analytics

import (
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"
)

const CalculationVersion = "2026.12-v1"

type PerformanceInput struct {
	Assets         []AssetSeries
	BaseCurrency   string
	InitialCapital float64
	Range          string // 1Y, 3Y, 5Y, 10Y, MAX, CUSTOM
	From           string
	To             string
	Mode           string // buy_and_hold or rebalanced
	Schedule       string
}

type SeriesPoint struct {
	Date     string  `json:"date"`
	Value    float64 `json:"value"`
	Drawdown float64 `json:"drawdown"`
}

type AnnualReturn struct {
	Year   int     `json:"year"`
	Return float64 `json:"return"`
}

type PerformanceMetrics struct {
	StartDate       string  `json:"startDate"`
	EndDate         string  `json:"endDate"`
	Years           float64 `json:"years"`
	StartValue      float64 `json:"startValue"`
	EndValue        float64 `json:"endValue"`
	TotalReturn     float64 `json:"totalReturn"`
	CAGR            float64 `json:"cagr"`
	AvgAnnualReturn float64 `json:"avgAnnualReturn"`
	Volatility      float64 `json:"volatility"`
	MaxDrawdown     float64 `json:"maxDrawdown"`
	BestYear        int     `json:"bestYear"`
	BestYearReturn  float64 `json:"bestYearReturn"`
	WorstYear       int     `json:"worstYear"`
	WorstYearReturn float64 `json:"worstYearReturn"`
}

type PerformanceResult struct {
	Series             []SeriesPoint      `json:"series"`
	AnnualReturns      []AnnualReturn     `json:"annualReturns"`
	Metrics            PerformanceMetrics `json:"metrics"`
	Warnings           []string           `json:"warnings"`
	Mode               string             `json:"mode"`
	Schedule           string             `json:"schedule,omitempty"`
	Range              string             `json:"range"`
	CalculationVersion string             `json:"calculationVersion"`
}

func rangeYears(r string) (float64, bool) {
	switch strings.ToUpper(strings.TrimSpace(r)) {
	case "1Y":
		return 1, true
	case "3Y":
		return 3, true
	case "5Y":
		return 5, true
	case "10Y":
		return 10, true
	}
	return 0, false
}

func ComputePerformance(in PerformanceInput) (PerformanceResult, error) {
	res := PerformanceResult{
		Series:             make([]SeriesPoint, 0),
		AnnualReturns:      make([]AnnualReturn, 0),
		Warnings:           make([]string, 0),
		Mode:               in.Mode,
		Schedule:           in.Schedule,
		Range:              in.Range,
		CalculationVersion: CalculationVersion,
	}
	if in.Mode == "" {
		in.Mode = "buy_and_hold"
	}
	if in.Range == "" {
		in.Range = "5Y"
	}
	if in.InitialCapital <= 0 {
		in.InitialCapital = 10000
	}
	if in.BaseCurrency == "" {
		return res, errors.New("missing base currency")
	}
	views := make([]*assetView, 0, len(in.Assets))
	for _, a := range in.Assets {
		if a.Weight <= 0 {
			continue
		}
		views = append(views, newAssetView(a, in.BaseCurrency))
	}
	if len(views) == 0 {
		return res, errors.New("portfolio has no holdings")
	}
	hasMarketAsset := false
	for _, v := range views {
		if !v.isCash {
			hasMarketAsset = true
			break
		}
	}

	// All dates for determining the requested window.
	allDates := commonDates(views, "", "")
	if len(allDates) == 0 {
		return res, fmt.Errorf("no common price history available")
	}

	requestedTo := in.To
	laterIndex := len(allDates) - 1
	if in.To != "" {
		laterIndex = sort.SearchStrings(allDates, in.To+"\x7f") - 1
		if laterIndex < 0 {
			return res, fmt.Errorf("no data on or before %s", in.To)
		}
	}
	endDate := allDates[laterIndex]
	endParsed, _ := ParseDate(endDate)

	var desiredStart string
	switch strings.ToUpper(in.Range) {
	case "MAX":
		desiredStart = allDates[0]
	case "CUSTOM":
		if in.From == "" {
			return res, errors.New("custom range requires from date")
		}
		desiredStart = in.From
	default:
		years, ok := rangeYears(in.Range)
		if !ok {
			return res, fmt.Errorf("unknown range %q", in.Range)
		}
		desiredStart = FormatDate(endParsed.AddDate(-int(years), 0, 0))
	}
	startIdx := sort.SearchStrings(allDates, desiredStart)
	if startIdx >= len(allDates) || startIdx > laterIndex {
		return res, errors.New("no common price history in the selected range")
	}
	dates := allDates[startIdx : laterIndex+1]
	// For CUSTOM with a to date, commonDates already respects it.
	if in.To != "" && dates[len(dates)-1] > in.To {
		// Trimming defensively (allDates are sorted and laterIndex respected).
		for len(dates) > 0 && dates[len(dates)-1] > in.To {
			dates = dates[:len(dates)-1]
		}
	}
	if len(dates) == 0 {
		return res, errors.New("no common price history in the selected range")
	}
	if hasMarketAsset && dates[0] > desiredStart && strings.ToUpper(in.Range) != "MAX" {
		res.Warnings = append(res.Warnings,
			fmt.Sprintf("Requested start %s predates common history; using %s instead.", desiredStart, dates[0]))
	}
	if requestedTo != "" && dates[len(dates)-1] < requestedTo {
		res.Warnings = append(res.Warnings,
			fmt.Sprintf("No common data after %s; series ends at %s.", requestedTo, dates[len(dates)-1]))
	}

	firstDate := dates[0]
	units := make([]float64, len(views))
	for i, v := range views {
		p, ok := v.basePrice(firstDate)
		if !ok || p <= 0 {
			return res, fmt.Errorf("missing start price for %s on %s", v.Instrument.Symbol, firstDate)
		}
		units[i] = v.Weight * in.InitialCapital / p
	}

	var reviewDates []string
	reviewIdx := 0
	if in.Mode == "rebalanced" {
		schedule := in.Schedule
		if schedule == "" {
			schedule = "annual"
		}
		startT, _ := ParseDate(firstDate)
		endT, _ := ParseDate(dates[len(dates)-1])
		reviewDates = ReviewDates(schedule, startT, endT)
	}

	values := make([]float64, 0, len(dates))
	series := make([]SeriesPoint, 0, len(dates))
	peak := 0.0
	for _, d := range dates {
		prices := make([]float64, len(views))
		for i, v := range views {
			p, ok := v.basePrice(d)
			if !ok {
				return res, fmt.Errorf("missing price for %s on %s", v.Instrument.Symbol, d)
			}
			prices[i] = p
		}
		value := 0.0
		for i := range views {
			value += units[i] * prices[i]
		}
		if in.Mode == "rebalanced" {
			for reviewIdx < len(reviewDates) && d >= reviewDates[reviewIdx] {
				for i := range views {
					units[i] = views[i].Weight * value / prices[i]
				}
				reviewIdx++
			}
		}
		if value > peak {
			peak = value
		}
		dd := 0.0
		if peak > 0 {
			dd = value/peak - 1
		}
		values = append(values, value)
		series = append(series, SeriesPoint{Date: d, Value: value, Drawdown: dd})
	}

	metrics := computeMetrics(dates, values, series)
	res.Series = series
	res.Metrics = metrics
	res.AnnualReturns = annualReturns(dates, values)
	for _, ar := range res.AnnualReturns {
		if metrics.BestYear == 0 || ar.Return > metrics.BestYearReturn {
			metrics.BestYear, metrics.BestYearReturn = ar.Year, ar.Return
		}
		if metrics.WorstYear == 0 || ar.Return < metrics.WorstYearReturn {
			metrics.WorstYear, metrics.WorstYearReturn = ar.Year, ar.Return
		}
	}
	if len(res.AnnualReturns) > 0 {
		sum := 0.0
		for _, ar := range res.AnnualReturns {
			sum += ar.Return
		}
		metrics.AvgAnnualReturn = sum / float64(len(res.AnnualReturns))
	}
	res.Metrics = metrics
	return res, nil
}

func computeMetrics(dates []string, values []float64, series []SeriesPoint) PerformanceMetrics {
	m := PerformanceMetrics{StartDate: dates[0], EndDate: dates[len(dates)-1], StartValue: values[0], EndValue: values[len(values)-1]}
	if len(dates) > 1 {
		startT, _ := ParseDate(dates[0])
		endT, _ := ParseDate(dates[len(dates)-1])
		m.Years = endT.Sub(startT).Hours() / 24 / 365.25
	}
	if m.StartValue > 0 {
		m.TotalReturn = m.EndValue/m.StartValue - 1
	}
	if m.Years > 0 && m.EndValue > 0 && m.StartValue > 0 {
		m.CAGR = math.Pow(m.EndValue/m.StartValue, 1/m.Years) - 1
	}
	if len(values) > 1 {
		rets := make([]float64, 0, len(values)-1)
		for i := 1; i < len(values); i++ {
			if values[i-1] > 0 {
				rets = append(rets, values[i]/values[i-1]-1)
			}
		}
		if len(rets) > 1 {
			mean := 0.0
			for _, r := range rets {
				mean += r
			}
			mean /= float64(len(rets))
			variance := 0.0
			for _, r := range rets {
				variance += (r - mean) * (r - mean)
			}
			variance /= float64(len(rets) - 1)
			m.Volatility = math.Sqrt(variance) * math.Sqrt(252)
		}
	}
	for _, p := range series {
		if p.Drawdown < m.MaxDrawdown {
			m.MaxDrawdown = p.Drawdown
		}
	}
	return m
}

func annualReturns(dates []string, values []float64) []AnnualReturn {
	type yearData struct {
		first float64
		last  float64
		has   bool
	}
	byYear := make(map[int]*yearData)
	prevLast := 0.0
	hasPrev := false
	for i, d := range dates {
		t, err := ParseDate(d)
		if err != nil {
			continue
		}
		yd, ok := byYear[t.Year()]
		if !ok {
			start := values[i]
			if hasPrev {
				start = prevLast
			}
			yd = &yearData{first: start}
			byYear[t.Year()] = yd
		}
		yd.last = values[i]
		yd.has = true
		prevLast = values[i]
		hasPrev = true
	}
	years := make([]int, 0, len(byYear))
	for y := range byYear {
		years = append(years, y)
	}
	sort.Ints(years)
	out := make([]AnnualReturn, 0, len(years))
	for _, y := range years {
		yd := byYear[y]
		if !yd.has || yd.first <= 0 {
			continue
		}
		out = append(out, AnnualReturn{Year: y, Return: yd.last/yd.first - 1})
	}
	return out
}

// ParseRangeLabel is a small helper for UI/query values.
func ParseRangeLabel(r string) string {
	if r == "" {
		return "5Y"
	}
	return strings.ToUpper(r)
}

// helper for tests or callers needing a year offset
func addYears(date string, years int) string {
	t, err := ParseDate(date)
	if err != nil {
		return date
	}
	return FormatDate(t.AddDate(-years, 0, 0))
}
