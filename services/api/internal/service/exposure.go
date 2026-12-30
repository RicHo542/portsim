package service

import (
	"context"
	"errors"
	"math"

	"portsim/api/internal/analytics"
	"portsim/api/internal/model"
	"portsim/api/internal/store"
)

// ExposurePreview computes look-through exposure for unsaved draft holdings.
// Weights are normalised across the entered positive weights so the preview is
// useful while a portfolio is still being built or edited.
func (s *Service) ExposurePreview(ctx context.Context, holdings []model.HoldingWeight) (analytics.ExposureResult, error) {
	cleaned := make([]model.HoldingWeight, 0, len(holdings))
	seen := map[string]bool{}
	total := 0.0
	for _, h := range holdings {
		if math.IsNaN(h.Weight) || math.IsInf(h.Weight, 0) || h.Weight < 0 {
			return analytics.ExposureResult{}, bad("holding weights must be zero or positive")
		}
		if h.Weight == 0 {
			continue
		}
		if seen[h.InstrumentID] {
			return analytics.ExposureResult{}, bad("each instrument may appear only once in the preview")
		}
		seen[h.InstrumentID] = true
		cleaned = append(cleaned, h)
		total += h.Weight
	}
	if len(cleaned) == 0 || total <= 0 {
		return analytics.ExposureResult{}, bad("add at least one holding with a positive weight to preview exposure")
	}
	items := make([]weightedInstrument, 0, len(cleaned))
	for _, h := range cleaned {
		inst, err := s.Store.GetInstrument(ctx, h.InstrumentID)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return analytics.ExposureResult{}, bad("a holding no longer exists in the instrument catalogue")
			}
			return analytics.ExposureResult{}, err
		}
		items = append(items, weightedInstrument{Instrument: *inst, Weight: h.Weight / total})
	}
	exposureHoldings, err := s.loadExposureHoldings(ctx, items)
	if err != nil {
		return analytics.ExposureResult{}, err
	}
	return analytics.ComputeExposure(exposureHoldings), nil
}

type ExposureComparisonResponse struct {
	Current           analytics.ExposureResult         `json:"current"`
	Target            *analytics.ExposureResult        `json:"target,omitempty"`
	CurrentGuardrails []analytics.ConstraintEvaluation `json:"currentGuardrails"`
	TargetGuardrails  []analytics.ConstraintEvaluation `json:"targetGuardrails"`
	Warnings          []string                         `json:"warnings"`
}

// ExposureComparison returns the saved portfolio exposure, and — when valid
// target weights exist — the target allocation's exposure plus guardrail checks.
func (s *Service) ExposureComparison(ctx context.Context, portfolioID string) (*ExposureComparisonResponse, error) {
	p, err := s.Store.GetPortfolio(ctx, portfolioID)
	if err != nil {
		return nil, err
	}
	current, err := s.Exposure(ctx, portfolioID)
	if err != nil {
		return nil, err
	}
	resp := &ExposureComparisonResponse{
		Current: current, CurrentGuardrails: make([]analytics.ConstraintEvaluation, 0),
		TargetGuardrails: make([]analytics.ConstraintEvaluation, 0),
		Warnings:         make([]string, 0),
	}
	policy, err := s.GetPolicy(ctx, portfolioID)
	if err != nil {
		return nil, err
	}
	if policy == nil || len(policy.Targets) == 0 {
		return resp, nil
	}
	targetWeights := make(map[string]float64, len(policy.Targets))
	sum := 0.0
	for _, t := range policy.Targets {
		targetWeights[t.InstrumentID] = t.Weight
		sum += t.Weight
	}
	if math.Abs(sum-1) > 0.001 {
		resp.Warnings = append(resp.Warnings, "Target weights must total 100% before the target mix can be compared with the current portfolio.")
		return resp, nil
	}
	target, err := s.exposureForWeights(ctx, targetWeights, p.BaseCurrency)
	if err != nil {
		return nil, err
	}
	resp.Target = &target
	if len(policy.Constraints) > 0 {
		resp.CurrentGuardrails = analytics.EvaluateConstraints(current.Dimensions, policy.Constraints)
		resp.TargetGuardrails = analytics.EvaluateConstraints(target.Dimensions, policy.Constraints)
	}
	return resp, nil
}
