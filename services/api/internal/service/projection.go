package service

import (
	"context"

	"portsim/api/internal/analytics"
	"portsim/api/internal/model"
)

type ProjectionRequest struct {
	InitialCapital      *float64            `json:"initialCapital,omitempty"`
	MonthlyContribution *float64            `json:"monthlyContribution,omitempty"`
	TargetAmount        *float64            `json:"targetAmount,omitempty"`
	TargetYears         *int                `json:"targetYears,omitempty"`
	LookbackYears       *int                `json:"lookbackYears,omitempty"`
	WindowMode          *string             `json:"windowMode,omitempty"`
	GrowthOverrides     *map[string]float64 `json:"growthOverrides,omitempty"`
}

// cleanOverridesForPortfolio strips override entries for instruments no longer held.
func cleanOverridesForPortfolio(p *model.Portfolio, overrides map[string]float64) map[string]float64 {
	clean := map[string]float64{}
	held := map[string]bool{}
	for _, h := range p.Holdings {
		held[h.Instrument.ID] = true
	}
	for k, v := range overrides {
		if held[k] {
			clean[k] = v
		}
	}
	return clean
}

func resolveProjectionWindow(p *model.Portfolio, requested *string) (string, error) {
	mode := p.ProjectionWindowMode
	if mode == "" {
		mode = analytics.WindowModePerHolding
	}
	if requested != nil {
		mode = *requested
	}
	if !analytics.IsValidWindowMode(mode) {
		return "", bad("history window must be common or per_holding")
	}
	return mode, nil
}

func (s *Service) Projection(ctx context.Context, id string, req ProjectionRequest) (analytics.ProjectionResult, error) {
	p, err := s.Store.GetPortfolio(ctx, id)
	if err != nil {
		return analytics.ProjectionResult{}, err
	}
	initial := p.InitialCapital
	monthly := p.MonthlyContribution
	target := p.TargetAmount
	years := p.TargetYears
	lookback := p.ProjectionLookbackYears
	overrides := p.GrowthOverrides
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
	if req.GrowthOverrides != nil {
		overrides = *req.GrowthOverrides
	}
	windowMode, err := resolveProjectionWindow(p, req.WindowMode)
	if err != nil {
		return analytics.ProjectionResult{}, err
	}
	if initial < 0 || monthly < 0 || target < 0 {
		return analytics.ProjectionResult{}, bad("capital, contribution and target must not be negative")
	}
	if years < 1 || years > 80 {
		return analytics.ProjectionResult{}, bad("projection duration must be between 1 and 80 years")
	}
	if lookback < 0 || lookback > 30 {
		return analytics.ProjectionResult{}, bad("lookback must be between 0 (max available) and 30 years")
	}
	assets, err := s.loadAssetSeries(ctx, portfolioItems(p), p.BaseCurrency)
	if err != nil {
		return analytics.ProjectionResult{}, err
	}
	res, err := analytics.ComputeProjection(analytics.ProjectionInput{
		Assets: assets, BaseCurrency: p.BaseCurrency, LookbackYears: lookback, WindowMode: windowMode,
		InitialCapital: initial, MonthlyContribution: monthly, TargetAmount: target, Years: years,
		Overrides: cleanOverridesForPortfolio(p, overrides),
	})
	if err != nil {
		return analytics.ProjectionResult{}, &ValidationError{Message: err.Error()}
	}
	return res, nil
}
