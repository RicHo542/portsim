package analytics

import (
	"errors"
	"fmt"
	"math"
	"sort"
	"time"

	"portsim/api/internal/model"
)

const weightEpsilon = 1e-9

type RebalanceCheckInput struct {
	Assets    []AssetSeries // current weights; target-only instruments have Weight 0
	Targets   []model.TargetWeight
	Schedule  string
	BandType  string
	BandValue float64
	MinTrade  float64
	CostBps   float64
	Value     float64
}

type RebalanceCheckRow struct {
	InstrumentID  string   `json:"instrumentId"`
	Symbol        string   `json:"symbol"`
	Name          string   `json:"name"`
	Kind          string   `json:"kind"`
	CurrentWeight float64  `json:"currentWeight"`
	TargetWeight  float64  `json:"targetWeight"`
	Drift         float64  `json:"drift"`
	Breached      bool     `json:"breached"`
	Action        string   `json:"action"`
	TradeAmount   float64  `json:"tradeAmount"`
	ApproxShares  *float64 `json:"approxShares,omitempty"`
	BelowMinimum  bool     `json:"belowMinimum"`
}

type RebalanceCheckResult struct {
	Value          float64             `json:"value"`
	AsOf           string              `json:"asOf"`
	Schedule       string              `json:"schedule"`
	BandType       string              `json:"bandType"`
	BandValue      float64             `json:"bandValue"`
	MinTrade       float64             `json:"minTrade"`
	CostBps        float64             `json:"costBps"`
	Rows           []RebalanceCheckRow `json:"rows"`
	Breached       bool                `json:"breached"`
	BreachedRows   []string            `json:"breachedRows"`
	NextReviewDate string              `json:"nextReviewDate"`
	LastReviewDate string              `json:"lastReviewDate"`
	TotalTurnover  float64             `json:"totalTurnover"`
	EstimatedCost  float64             `json:"estimatedCost"`
	Warnings       []string            `json:"warnings"`
}

func targetMap(targets []model.TargetWeight) map[string]float64 {
	m := make(map[string]float64, len(targets))
	for _, t := range targets {
		m[t.InstrumentID] = t.Weight
	}
	return m
}

func breached(current, target float64, bandType string, band float64) bool {
	if target <= weightEpsilon {
		return current > weightEpsilon
	}
	diff := math.Abs(current - target)
	if bandType == "relative" {
		return diff/target > band+1e-9
	}
	return diff > band+1e-9
}

func maxAbsDrift(views []*assetView, weights []float64, targets map[string]float64) float64 {
	maxDrift := 0.0
	for i, v := range views {
		t := targets[v.Instrument.ID]
		d := math.Abs(weights[i] - t)
		if d > maxDrift {
			maxDrift = d
		}
	}
	return maxDrift
}

func latestBasePrice(v *assetView) (string, float64, bool) {
	for i := len(v.Bars) - 1; i >= 0; i-- {
		if p, ok := v.basePrice(v.Bars[i].Date); ok {
			return v.Bars[i].Date, p, true
		}
	}
	return "", 0, false
}

// ComputeRebalanceCheck compares the saved weights against target weights and
// produces a cash-balanced trade list at the latest available prices.
func ComputeRebalanceCheck(in RebalanceCheckInput, baseCurrency string) (RebalanceCheckResult, error) {
	if in.Value <= 0 {
		in.Value = 10000
	}
	if in.BandType == "" {
		in.BandType = "absolute"
	}
	if in.Schedule == "" {
		in.Schedule = "quarterly"
	}
	res, err := newCheckResult(in)
	if err != nil {
		return res, err
	}
	targets := targetMap(in.Targets)
	targetSum := 0.0
	for _, t := range targets {
		targetSum += t
	}
	if math.Abs(targetSum-1) > 1e-4 {
		return res, fmt.Errorf("target weights must sum to 100%% (currently %.2f%%)", targetSum*100)
	}
	views := make([]*assetView, 0, len(in.Assets))
	for _, a := range in.Assets {
		if a.Weight <= 0 && targets[a.Instrument.ID] <= 0 {
			continue
		}
		views = append(views, newAssetView(a, baseCurrency))
	}
	if len(views) == 0 {
		return res, errors.New("no holdings or targets available")
	}
	sumAbsTrade := 0.0
	for _, v := range views {
		row := RebalanceCheckRow{
			InstrumentID: v.Instrument.ID, Symbol: v.Instrument.Symbol, Name: v.Instrument.Name, Kind: v.Instrument.Kind,
			CurrentWeight: v.Weight, TargetWeight: targets[v.Instrument.ID],
		}
		row.Drift = row.CurrentWeight - row.TargetWeight
		row.Breached = breached(row.CurrentWeight, row.TargetWeight, in.BandType, in.BandValue)
		delta := (row.TargetWeight - row.CurrentWeight) * in.Value
		if math.Abs(delta) < 0.005 {
			delta = 0
		}
		row.TradeAmount = delta
		switch {
		case delta > 0:
			row.Action = "Buy"
		case delta < 0:
			row.Action = "Sell"
		default:
			row.Action = "Hold"
		}
		row.BelowMinimum = in.MinTrade > 0 && delta != 0 && math.Abs(delta) < in.MinTrade
		if v.Instrument.Kind != "cash" {
			date, price, ok := latestBasePrice(v)
			if ok && date > res.AsOf {
				res.AsOf = date
			}
			if delta != 0 {
				if ok && price > 0 {
					shares := math.Abs(delta) / price
					row.ApproxShares = &shares
				} else {
					res.Warnings = append(res.Warnings, fmt.Sprintf("No latest price available for %s; share estimate omitted.", v.Instrument.Symbol))
				}
			}
		}
		sumAbsTrade += math.Abs(delta)
		if row.Breached {
			res.Breached = true
			res.BreachedRows = append(res.BreachedRows, v.Instrument.Symbol)
		}
		res.Rows = append(res.Rows, row)
	}
	sort.Slice(res.Rows, func(i, j int) bool {
		if res.Rows[i].CurrentWeight == res.Rows[j].CurrentWeight {
			return res.Rows[i].Symbol < res.Rows[j].Symbol
		}
		return res.Rows[i].CurrentWeight > res.Rows[j].CurrentWeight
	})
	if len(res.Rows) > 0 {
		res.TotalTurnover = sumAbsTrade / (2 * in.Value)
		res.EstimatedCost = sumAbsTrade * in.CostBps / 10000
	}
	now := time.Now().UTC()
	res.LastReviewDate = LatestReviewDate(in.Schedule, now)
	res.NextReviewDate = NextReviewDate(in.Schedule, now)
	if len(views) > 0 && res.AsOf == "" && views[0].Instrument.Kind == "cash" {
		res.AsOf = FormatDate(now)
	}
	return res, nil
}

func newCheckResult(in RebalanceCheckInput) (RebalanceCheckResult, error) {
	res := RebalanceCheckResult{
		Value: in.Value, Schedule: in.Schedule, BandType: in.BandType, BandValue: in.BandValue,
		MinTrade: in.MinTrade, CostBps: in.CostBps, Rows: make([]RebalanceCheckRow, 0),
		BreachedRows: make([]string, 0), Warnings: make([]string, 0),
	}
	if in.Value <= 0 {
		in.Value = 10000
	}
	if in.BandType == "" {
		in.BandType = "absolute"
	}
	if in.Schedule == "" {
		in.Schedule = "quarterly"
	}
	res.Value = in.Value
	if len(in.Targets) == 0 {
		return res, errors.New("no rebalance targets have been configured")
	}
	return res, nil
}

type RebalanceTrade struct {
	InstrumentID string  `json:"instrumentId"`
	Symbol       string  `json:"symbol"`
	Name         string  `json:"name"`
	Action       string  `json:"action"`
	Amount       float64 `json:"amount"`
	WeightBefore float64 `json:"weightBefore"`
	WeightTarget float64 `json:"weightTarget"`
}

type RebalanceEvent struct {
	Date           string           `json:"date"`
	Value          float64          `json:"value"`
	MaxDriftBefore float64          `json:"maxDriftBefore"`
	BreachedRows   []string         `json:"breachedRows"`
	Turnover       float64          `json:"turnover"`
	EstimatedCost  float64          `json:"estimatedCost"`
	Trades         []RebalanceTrade `json:"trades"`
}

type FinalWeight struct {
	InstrumentID string  `json:"instrumentId"`
	Symbol       string  `json:"symbol"`
	Name         string  `json:"name"`
	Weight       float64 `json:"weight"`
	TargetWeight float64 `json:"targetWeight"`
	Drift        float64 `json:"drift"`
}

type SimulationSummary struct {
	StartValue         float64  `json:"startValue"`
	EndValue           float64  `json:"endValue"`
	RebalanceCount     int      `json:"rebalanceCount"`
	TotalTurnover      float64  `json:"totalTurnover"`
	EstimatedCost      float64  `json:"estimatedCost"`
	FinalMaxDrift      float64  `json:"finalMaxDrift"`
	AverageDaysBetween *float64 `json:"averageDaysBetween,omitempty"`
}

type SimulationInput struct {
	Assets       []AssetSeries
	Targets      []model.TargetWeight
	BaseCurrency string
	Schedule     string
	BandType     string
	BandValue    float64
	CostBps      float64
	From         string
	To           string
	InitialValue float64
}

type SimulationPoint struct {
	Date     string  `json:"date"`
	MaxDrift float64 `json:"maxDrift"`
	Value    float64 `json:"value"`
}

type SimulationResult struct {
	From         string            `json:"from"`
	To           string            `json:"to"`
	Schedule     string            `json:"schedule"`
	BandType     string            `json:"bandType"`
	BandValue    float64           `json:"bandValue"`
	Series       []SimulationPoint `json:"series"`
	Events       []RebalanceEvent  `json:"events"`
	Summary      SimulationSummary `json:"summary"`
	FinalWeights []FinalWeight     `json:"finalWeights"`
	Warnings     []string          `json:"warnings"`
}

// SimulateRebalancing runs a scheduled-review + band-breach policy over daily history.
func SimulateRebalancing(in SimulationInput) (SimulationResult, error) {
	res := SimulationResult{
		Schedule: in.Schedule, Series: make([]SimulationPoint, 0), Events: make([]RebalanceEvent, 0),
		FinalWeights: make([]FinalWeight, 0), Warnings: make([]string, 0),
	}
	if in.InitialValue <= 0 {
		in.InitialValue = 100000
	}
	if in.Schedule == "" {
		in.Schedule = "quarterly"
	}
	if in.BandType == "" {
		in.BandType = "absolute"
	}
	res.BandType = in.BandType
	res.BandValue = in.BandValue
	if len(in.Targets) == 0 {
		return res, errors.New("no rebalance targets have been configured")
	}
	targets := targetMap(in.Targets)
	targetSum := 0.0
	for _, t := range targets {
		targetSum += t
	}
	if math.Abs(targetSum-1) > 1e-4 {
		return res, fmt.Errorf("target weights must sum to 100%% (currently %.2f%%)", targetSum*100)
	}
	views := make([]*assetView, 0, len(in.Assets))
	for _, a := range in.Assets {
		if a.Weight <= 0 && targets[a.Instrument.ID] <= 0 {
			continue
		}
		views = append(views, newAssetView(a, in.BaseCurrency))
	}
	if len(views) == 0 {
		return res, errors.New("no holdings or targets available")
	}
	allDates := commonDates(views, "", "")
	if len(allDates) == 0 {
		return res, errors.New("no common price history available")
	}
	fromIdx := 0
	if in.From != "" {
		fromIdx = sort.SearchStrings(allDates, in.From)
	}
	toIdx := len(allDates) - 1
	if in.To != "" {
		toIdx = sort.SearchStrings(allDates, in.To+"\x7f") - 1
	}
	if fromIdx >= len(allDates) || toIdx < fromIdx {
		return res, errors.New("no common price history in the selected simulation window")
	}
	dates := allDates[fromIdx : toIdx+1]
	res.From, res.To = dates[0], dates[len(dates)-1]
	if in.From != "" && res.From > in.From {
		res.Warnings = append(res.Warnings, fmt.Sprintf("No common data at %s; simulation starts at %s.", in.From, res.From))
	}

	// Initial units from the saved (current) weights.
	units := make([]float64, len(views))
	first := dates[0]
	for i, v := range views {
		p, ok := v.basePrice(first)
		if !ok || p <= 0 {
			return res, fmt.Errorf("missing start price for %s on %s", v.Instrument.Symbol, first)
		}
		units[i] = v.Weight * in.InitialValue / p
	}
	firstT, _ := ParseDate(dates[0])
	lastT, _ := ParseDate(dates[len(dates)-1])
	reviewDates := ReviewDates(in.Schedule, firstT, lastT)
	reviewIdx := 0

	eventTimes := make([]time.Time, 0)
	lastValue := in.InitialValue
	finalWeights := make([]float64, len(views))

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
		weights := make([]float64, len(views))
		for i := range views {
			weights[i] = units[i] * prices[i]
			value += weights[i]
		}
		lastValue = value
		fracWeights := make([]float64, len(views))
		if value > 0 {
			for i := range views {
				fracWeights[i] = units[i] * prices[i] / value
			}
		}
		preDrift := maxAbsDrift(views, fracWeights, targets)
		curveDrift := preDrift
		if reviewIdx < len(reviewDates) && d >= reviewDates[reviewIdx] {
			// Consume any scheduled reviews up to this trading day.
			for reviewIdx < len(reviewDates) && d >= reviewDates[reviewIdx] {
				reviewIdx++
			}
			breachedRows := make([]string, 0)
			for i, v := range views {
				w := 0.0
				if value > 0 {
					w = units[i] * prices[i] / value
				}
				if breached(w, targets[v.Instrument.ID], in.BandType, in.BandValue) {
					breachedRows = append(breachedRows, v.Instrument.Symbol)
				}
			}
			if len(breachedRows) > 0 {
				if value <= 0 {
					continue
				}
				for i := range views {
					weights[i] = units[i] * prices[i] / value
				}
				trades := make([]RebalanceTrade, 0)
				sumAbs := 0.0
				for i, v := range views {
					t := targets[v.Instrument.ID]
					delta := (t - weights[i]) * value
					if math.Abs(delta) < 0.005 {
						continue
					}
					action := "Buy"
					if delta < 0 {
						action = "Sell"
					}
					trades = append(trades, RebalanceTrade{
						InstrumentID: v.Instrument.ID, Symbol: v.Instrument.Symbol, Name: v.Instrument.Name,
						Action: action, Amount: delta, WeightBefore: weights[i], WeightTarget: t,
					})
					sumAbs += math.Abs(delta)
				}
				event := RebalanceEvent{
					Date: d, Value: value, BreachedRows: breachedRows,
					MaxDriftBefore: preDrift,
					Turnover:       sumAbs / (2 * value), EstimatedCost: sumAbs * in.CostBps / 10000,
					Trades: trades,
				}
				res.Events = append(res.Events, event)
				dt, _ := ParseDate(d)
				eventTimes = append(eventTimes, dt)
				for i, v := range views {
					t := targets[v.Instrument.ID]
					units[i] = t * value / prices[i]
				}
				// The plotted drift drops back to the post-rebalance level; the
				// event marker itself uses the pre-rebalance drift.
				postWeights := make([]float64, len(views))
				if value > 0 {
					for i := range views {
						postWeights[i] = units[i] * prices[i] / value
					}
				}
				curveDrift = maxAbsDrift(views, postWeights, targets)
			}
		}
		res.Series = append(res.Series, SimulationPoint{Date: d, MaxDrift: curveDrift, Value: value})
		for i := range views {
			finalWeights[i] = 0
			if lastValue > 0 {
				finalWeights[i] = units[i] * prices[i] / lastValue
			}
		}
	}

	res.Summary = SimulationSummary{StartValue: in.InitialValue, EndValue: lastValue, RebalanceCount: len(res.Events)}
	totalTurnover, totalCost := 0.0, 0.0
	for _, e := range res.Events {
		totalTurnover += e.Turnover
		totalCost += e.EstimatedCost
	}
	res.Summary.TotalTurnover = totalTurnover
	res.Summary.EstimatedCost = totalCost
	if len(eventTimes) >= 2 {
		days := eventTimes[len(eventTimes)-1].Sub(eventTimes[0]).Hours() / 24 / float64(len(eventTimes)-1)
		res.Summary.AverageDaysBetween = &days
	}
	for i, v := range views {
		t := targets[v.Instrument.ID]
		fw := FinalWeight{
			InstrumentID: v.Instrument.ID, Symbol: v.Instrument.Symbol, Name: v.Instrument.Name,
			Weight: finalWeights[i], TargetWeight: t, Drift: finalWeights[i] - t,
		}
		res.FinalWeights = append(res.FinalWeights, fw)
		d := math.Abs(fw.Drift)
		if d > res.Summary.FinalMaxDrift {
			res.Summary.FinalMaxDrift = d
		}
	}
	return res, nil
}
