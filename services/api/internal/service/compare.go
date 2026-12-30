package service

import (
	"context"
	"errors"
	"fmt"
	"math"
	"portsim/api/internal/analytics"
	"portsim/api/internal/model"
	"portsim/api/internal/store"
	"strings"
)

type CompareProjection struct {
	MonthlyContribution float64 `json:"monthlyContribution"`
	TargetAmount        float64 `json:"targetAmount"`
	Years               int     `json:"years"`
	LookbackYears       int     `json:"lookbackYears"`
	WindowMode          string  `json:"windowMode,omitempty"`
}

type CompareWhatIf struct {
	BasePortfolioID string                `json:"basePortfolioId"`
	Name            string                `json:"name"`
	Holdings        []model.HoldingWeight `json:"holdings"`
}

type CompareRequest struct {
	PortfolioIDs   []string           `json:"portfolioIds"`
	Range          string             `json:"range"`
	From           string             `json:"from"`
	To             string             `json:"to"`
	InitialCapital float64            `json:"initialCapital"`
	BaseCurrency   string             `json:"baseCurrency"`
	Mode           string             `json:"mode"`
	Schedule       string             `json:"schedule"`
	Projection     *CompareProjection `json:"projection,omitempty"`
	WhatIf         *CompareWhatIf     `json:"whatIf,omitempty"`
}

// buildWhatIfPortfolio creates an unsaved virtual portfolio from a saved base
// portfolio and draft holdings. It is used only inside a comparison request.
func (s *Service) buildWhatIfPortfolio(ctx context.Context, spec *CompareWhatIf) (*model.Portfolio, error) {
	if spec == nil || strings.TrimSpace(spec.BasePortfolioID) == "" {
		return nil, bad("a what-if comparison needs a base portfolio")
	}
	base, err := s.Store.GetPortfolio(ctx, spec.BasePortfolioID)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			return nil, bad("the what-if base portfolio no longer exists")
		}
		return nil, err
	}
	name := strings.TrimSpace(spec.Name)
	if name == "" {
		name = base.Name + " (what-if)"
	}
	if len(name) > 120 {
		return nil, bad("the what-if name must be at most 120 characters")
	}
	seen := map[string]bool{}
	total := 0.0
	cleaned := make([]model.HoldingWeight, 0, len(spec.Holdings))
	for _, h := range spec.Holdings {
		if math.IsNaN(h.Weight) || math.IsInf(h.Weight, 0) || h.Weight < 0 {
			return nil, bad("what-if weights must be zero or positive")
		}
		if h.Weight == 0 {
			continue
		}
		if seen[h.InstrumentID] {
			return nil, bad("each instrument may appear only once in the what-if portfolio")
		}
		seen[h.InstrumentID] = true
		total += h.Weight
		cleaned = append(cleaned, h)
	}
	if len(cleaned) == 0 {
		return nil, bad("a what-if portfolio needs at least one holding")
	}
	if math.Abs(total-1) > 0.001 {
		return nil, bad("what-if weights must sum to 100%% (currently %.2f%%)", total*100)
	}
	holdings := make([]model.PortfolioHolding, 0, len(cleaned))
	held := map[string]bool{}
	for _, h := range cleaned {
		inst, err := s.Store.GetInstrument(ctx, h.InstrumentID)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, bad("a what-if instrument no longer exists in the catalogue")
			}
			return nil, err
		}
		held[inst.ID] = true
		holdings = append(holdings, model.PortfolioHolding{Instrument: *inst, Weight: h.Weight / total})
	}
	virtual := *base
	virtual.ID = "what-if"
	virtual.Name = name
	virtual.Holdings = holdings
	virtual.GrowthOverrides = map[string]float64{}
	for id, v := range base.GrowthOverrides {
		if held[id] {
			virtual.GrowthOverrides[id] = v
		}
	}
	virtual.Favorite = false
	virtual.Tags = []string{}
	return &virtual, nil
}

type ComparePortfolio struct {
	ID           string                      `json:"id"`
	Name         string                      `json:"name"`
	BaseCurrency string                      `json:"baseCurrency"`
	Performance  analytics.PerformanceResult `json:"performance"`
	Exposure     analytics.ExposureResult    `json:"exposure"`
	Projection   *analytics.ProjectionResult `json:"projection,omitempty"`
}

type CompareResponse struct {
	Currency           string             `json:"currency"`
	Range              string             `json:"range"`
	From               string             `json:"from"`
	To                 string             `json:"to"`
	InitialCapital     float64            `json:"initialCapital"`
	Portfolios         []ComparePortfolio `json:"portfolios"`
	Notes              []string           `json:"notes"`
	CalculationVersion string             `json:"calculationVersion"`
}

func (s *Service) Compare(ctx context.Context, req CompareRequest) (*CompareResponse, error) {
	if len(req.PortfolioIDs) < 2 || len(req.PortfolioIDs) > 4 {
		return nil, bad("select between 2 and 4 portfolios to compare")
	}
	seen := map[string]bool{}
	portfolios := make([]*model.Portfolio, 0, len(req.PortfolioIDs))
	for _, id := range req.PortfolioIDs {
		if seen[id] {
			return nil, bad("each portfolio may appear only once in a comparison")
		}
		seen[id] = true
		p, err := s.Store.GetPortfolio(ctx, id)
		if err != nil {
			return nil, err
		}
		portfolios = append(portfolios, p)
	}
	if req.WhatIf != nil {
		whatIf, err := s.buildWhatIfPortfolio(ctx, req.WhatIf)
		if err != nil {
			return nil, err
		}
		portfolios = append(portfolios, whatIf)
	}
	base := strings.ToUpper(strings.TrimSpace(req.BaseCurrency))
	if base == "" {
		base = portfolios[0].BaseCurrency
	}
	if !isSupportedCurrency(base) {
		return nil, bad("unsupported comparison currency")
	}
	initial := req.InitialCapital
	if initial <= 0 {
		initial = 10000
	}
	mode := "buy_and_hold"
	schedule := ""
	if req.Mode == "rebalanced" {
		mode = "rebalanced"
		schedule = req.Schedule
		if schedule == "" {
			schedule = "annual"
		}
		schedule = normalizeSchedule(schedule)
	}

	// Union of instruments across the portfolios; missing ones get weight 0.
	union := map[string]model.Instrument{}
	order := make([]string, 0)
	for _, p := range portfolios {
		for _, h := range p.Holdings {
			if _, ok := union[h.Instrument.ID]; !ok {
				union[h.Instrument.ID] = h.Instrument
				order = append(order, h.Instrument.ID)
			}
		}
	}
	unionItems := make([]weightedInstrument, 0, len(order))
	for _, id := range order {
		unionItems = append(unionItems, weightedInstrument{Instrument: union[id], Weight: 0})
	}
	unionAssets, err := s.loadAssetSeries(ctx, unionItems, base)
	if err != nil {
		return nil, err
	}
	// Index union assets and produce per-portfolio asset slices with real weights.
	assetsByPortfolio := make([][]analytics.AssetSeries, len(portfolios))
	for pi, p := range portfolios {
		weights := map[string]float64{}
		for _, h := range p.Holdings {
			weights[h.Instrument.ID] = h.Weight
		}
		assets := make([]analytics.AssetSeries, 0, len(unionAssets))
		for i := range unionAssets {
			a := unionAssets[i]
			a.Weight = weights[a.Instrument.ID]
			if a.Weight <= 0 {
				continue
			}
			assets = append(assets, a)
		}
		assetsByPortfolio[pi] = assets
	}
	runPerf := func(pi int, rangeName, from, to string) (analytics.PerformanceResult, error) {
		return analytics.ComputePerformance(analytics.PerformanceInput{
			Assets: assetsByPortfolio[pi], BaseCurrency: base, InitialCapital: initial,
			Range: rangeName, From: from, To: to, Mode: mode, Schedule: schedule,
		})
	}
	rangeName := strings.ToUpper(strings.TrimSpace(req.Range))
	if rangeName == "" {
		rangeName = "5Y"
	}
	firstPass := make([]analytics.PerformanceResult, len(portfolios))
	commonStart, commonEnd := "", ""
	for pi := range portfolios {
		from, to := req.From, req.To
		if rangeName != "CUSTOM" {
			from = ""
		}
		if rangeName != "CUSTOM" && rangeName != "MAX" {
			to = req.To
		}
		if rangeName == "CUSTOM" && from == "" {
			return nil, bad("custom comparison range requires a from date")
		}
		perf, err := runPerf(pi, rangeName, from, to)
		if err != nil {
			return nil, &ValidationError{Message: fmt.Sprintf("%s: %v", portfolios[pi].Name, err)}
		}
		firstPass[pi] = perf
		if pi == 0 || perf.Metrics.StartDate > commonStart {
			commonStart = perf.Metrics.StartDate
		}
		if pi == 0 || perf.Metrics.EndDate < commonEnd {
			commonEnd = perf.Metrics.EndDate
		}
	}
	if commonStart > commonEnd {
		return nil, bad("the selected portfolios have no overlapping history in this range")
	}
	resp := &CompareResponse{
		Currency: base, Range: rangeName, From: commonStart, To: commonEnd, InitialCapital: initial,
		Portfolios: make([]ComparePortfolio, len(portfolios)), Notes: make([]string, 0),
		CalculationVersion: analytics.CalculationVersion,
	}
	resp.Notes = append(resp.Notes, fmt.Sprintf("All portfolios are aligned to common history from %s to %s and converted to %s.", commonStart, commonEnd, base))
	if mode == "rebalanced" {
		resp.Notes = append(resp.Notes, fmt.Sprintf("Performance assumes rebalancing every %s period.", schedule))
	}
	if req.WhatIf != nil {
		resp.Notes = append(resp.Notes, "The what-if portfolio is a temporary calculation; it is not saved and does not change its base portfolio.")
	}
	projectionWindowMode := ""
	if req.Projection != nil {
		projectionWindowMode = req.Projection.WindowMode
		if projectionWindowMode == "" {
			projectionWindowMode = analytics.WindowModeCommon
		}
		if !analytics.IsValidWindowMode(projectionWindowMode) {
			return nil, bad("projection history window must be common or per_holding")
		}
		if req.Projection.Years < 1 || req.Projection.Years > 80 {
			return nil, bad("projection duration must be between 1 and 80 years")
		}
		if req.Projection.LookbackYears < 0 || req.Projection.LookbackYears > 30 {
			return nil, bad("lookback must be between 0 and 30 years")
		}
		if req.Projection.MonthlyContribution < 0 || req.Projection.TargetAmount < 0 {
			return nil, bad("projection inputs must not be negative")
		}
		resp.Notes = append(resp.Notes,
			fmt.Sprintf("Projection growth assumptions use a %s history window.",
				map[string]string{analytics.WindowModeCommon: "common", analytics.WindowModePerHolding: "per-holding"}[projectionWindowMode]))
	}

	for pi, p := range portfolios {
		perf := firstPass[pi]
		if perf.Metrics.StartDate != commonStart || perf.Metrics.EndDate != commonEnd {
			aligned, err := runPerf(pi, "CUSTOM", commonStart, commonEnd)
			if err != nil {
				return nil, &ValidationError{Message: fmt.Sprintf("%s: %v", p.Name, err)}
			}
			perf = aligned
			perf.Warnings = []string{}
		}
		// Exposure for the saved holdings.
		eh, err := s.loadExposureHoldings(ctx, portfolioItems(p))
		if err != nil {
			return nil, err
		}
		cp := ComparePortfolio{ID: p.ID, Name: p.Name, BaseCurrency: p.BaseCurrency, Performance: perf, Exposure: analytics.ComputeExposure(eh)}
		if req.Projection != nil {
			proj, err := analytics.ComputeProjection(analytics.ProjectionInput{
				Assets: assetsByPortfolio[pi], BaseCurrency: base, LookbackYears: req.Projection.LookbackYears,
				WindowMode:     projectionWindowMode,
				InitialCapital: initial, MonthlyContribution: req.Projection.MonthlyContribution,
				TargetAmount: req.Projection.TargetAmount, Years: req.Projection.Years, Overrides: p.GrowthOverrides,
			})
			if err != nil {
				return nil, &ValidationError{Message: err.Error()}
			}
			cp.Projection = &proj
		}
		resp.Portfolios[pi] = cp
	}
	return resp, nil
}
