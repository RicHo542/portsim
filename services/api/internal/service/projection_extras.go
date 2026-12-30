package service

import (
	"context"

	"portsim/api/internal/analytics"
)

type HoldingOverviewRequest struct {
	LookbackYears   *int                `json:"lookbackYears,omitempty"`
	WindowMode      *string             `json:"windowMode,omitempty"`
	GrowthOverrides *map[string]float64 `json:"growthOverrides,omitempty"`
}

// HoldingOverview returns full-history statistics for one holding together
// with the growth assumption the projection engine applies under the supplied
// lookback, history-window mode and overrides.
func (s *Service) HoldingOverview(ctx context.Context, id, instrumentID string, req HoldingOverviewRequest) (analytics.HoldingOverview, error) {
	p, err := s.Store.GetPortfolio(ctx, id)
	if err != nil {
		return analytics.HoldingOverview{}, err
	}
	if instrumentID == "" {
		return analytics.HoldingOverview{}, bad("an instrument is required")
	}
	lookback := p.ProjectionLookbackYears
	if req.LookbackYears != nil {
		lookback = *req.LookbackYears
	}
	if lookback < 0 || lookback > 30 {
		return analytics.HoldingOverview{}, bad("lookback must be between 0 (max available) and 30 years")
	}
	mode, err := resolveProjectionWindow(p, req.WindowMode)
	if err != nil {
		return analytics.HoldingOverview{}, err
	}
	overrides := p.GrowthOverrides
	if req.GrowthOverrides != nil {
		overrides = *req.GrowthOverrides
	}
	assets, err := s.loadAssetSeries(ctx, portfolioItems(p), p.BaseCurrency)
	if err != nil {
		return analytics.HoldingOverview{}, err
	}
	var target *analytics.AssetSeries
	for i := range assets {
		if assets[i].Instrument.ID == instrumentID {
			target = &assets[i]
			break
		}
	}
	if target == nil {
		return analytics.HoldingOverview{}, bad("the requested holding is not part of this portfolio")
	}

	// Run the same deterministic engine used by the Savings target preview so
	// the highlighted window, CAGR and warnings are exactly what the user sees.
	proj, err := analytics.ComputeProjection(analytics.ProjectionInput{
		Assets: assets, BaseCurrency: p.BaseCurrency, LookbackYears: lookback, WindowMode: mode,
		InitialCapital: p.InitialCapital, MonthlyContribution: p.MonthlyContribution,
		TargetAmount: p.TargetAmount, Years: p.TargetYears,
		Overrides: cleanOverridesForPortfolio(p, overrides),
	})
	if err != nil {
		return analytics.HoldingOverview{}, &ValidationError{Message: err.Error()}
	}
	assumption := analytics.GrowthAssumption{
		InstrumentID: target.Instrument.ID, Symbol: target.Instrument.Symbol, Name: target.Instrument.Name,
		Kind: target.Instrument.Kind, Weight: target.Weight, Source: "missing",
		Warning: "this holding is not part of the projection assumptions",
	}
	for _, a := range proj.Assumptions {
		if a.InstrumentID == instrumentID {
			assumption = a
			break
		}
	}
	overview, err := analytics.ComputeHoldingOverview(analytics.HoldingOverviewInput{
		Asset: *target, BaseCurrency: p.BaseCurrency, WindowMode: mode, Assumption: assumption,
	})
	if err != nil {
		return analytics.HoldingOverview{}, &ValidationError{Message: err.Error()}
	}
	return overview, nil
}

type OutcomeSimulationRequest struct {
	InitialCapital      *float64 `json:"initialCapital,omitempty"`
	MonthlyContribution *float64 `json:"monthlyContribution,omitempty"`
	TargetAmount        *float64 `json:"targetAmount,omitempty"`
	TargetYears         *int     `json:"targetYears,omitempty"`
	LookbackYears       *int     `json:"lookbackYears,omitempty"`
}

// ProjectionSimulation runs the joint historical block bootstrap behind the
// Savings target "Range of outcomes" section. It always uses a common window
// across actual monthly returns; manual CAGR overrides affect only the
// deterministic projection.
func (s *Service) ProjectionSimulation(ctx context.Context, id string, req OutcomeSimulationRequest) (analytics.OutcomeSimulationResult, error) {
	p, err := s.Store.GetPortfolio(ctx, id)
	if err != nil {
		return analytics.OutcomeSimulationResult{}, err
	}
	initial := p.InitialCapital
	monthly := p.MonthlyContribution
	target := p.TargetAmount
	years := p.TargetYears
	lookback := p.ProjectionLookbackYears
	if req.InitialCapital != nil {
		initial = *req.InitialCapital
	}
	if req.MonthlyContribution != nil {
		monthly = *req.MonthlyContribution
	}
	if req.TargetAmount != nil {
		target = *req.TargetAmount
	}
	if req.TargetYears != nil {
		years = *req.TargetYears
	}
	if req.LookbackYears != nil {
		lookback = *req.LookbackYears
	}
	if initial < 0 || monthly < 0 || target < 0 {
		return analytics.OutcomeSimulationResult{}, bad("capital, contribution and target must not be negative")
	}
	if years < 1 || years > 80 {
		return analytics.OutcomeSimulationResult{}, bad("simulation duration must be between 1 and 80 years")
	}
	if lookback < 0 || lookback > 30 {
		return analytics.OutcomeSimulationResult{}, bad("lookback must be between 0 (max available) and 30 years")
	}
	assets, err := s.loadAssetSeries(ctx, portfolioItems(p), p.BaseCurrency)
	if err != nil {
		return analytics.OutcomeSimulationResult{}, err
	}
	res, err := analytics.ComputeOutcomeSimulation(analytics.OutcomeSimulationInput{
		Assets: assets, BaseCurrency: p.BaseCurrency, LookbackYears: lookback,
		InitialCapital: initial, MonthlyContribution: monthly, TargetAmount: target, Years: years,
	})
	if err != nil {
		return analytics.OutcomeSimulationResult{}, &ValidationError{Message: err.Error()}
	}
	return res, nil
}
