package service

import (
	"context"
	"errors"
	"math"
	"strings"

	"portsim/api/internal/analytics"
	"portsim/api/internal/model"
	"portsim/api/internal/store"
)

func (s *Service) GetPolicy(ctx context.Context, portfolioID string) (*model.RebalancePolicy, error) {
	p, err := s.Store.GetPortfolio(ctx, portfolioID)
	if err != nil {
		return nil, err
	}
	policy, err := s.Store.GetPolicy(ctx, portfolioID)
	if err != nil {
		return nil, err
	}
	if policy == nil {
		policy = &model.RebalancePolicy{
			PortfolioID: portfolioID, Schedule: "quarterly", BandType: "absolute", BandValue: 0.05,
			MinTrade: 0, CostBps: 10,
		}
		for _, h := range p.Holdings {
			policy.Targets = append(policy.Targets, model.TargetWeight{InstrumentID: h.Instrument.ID, Weight: h.Weight})
		}
	}
	if policy.Targets == nil {
		policy.Targets = make([]model.TargetWeight, 0)
	}
	if policy.Constraints == nil {
		policy.Constraints = make([]model.ExposureConstraint, 0)
	}
	return policy, nil
}

func (s *Service) SavePolicy(ctx context.Context, portfolioID string, in model.RebalancePolicy) (*model.RebalancePolicy, error) {
	p, err := s.Store.GetPortfolio(ctx, portfolioID)
	if err != nil {
		return nil, err
	}
	in.PortfolioID = portfolioID
	switch in.Schedule {
	case "monthly", "quarterly", "semiannual", "annual":
	default:
		return nil, bad("schedule must be monthly, quarterly, semiannual or annual")
	}
	if in.BandType != "absolute" && in.BandType != "relative" {
		return nil, bad("band type must be absolute or relative")
	}
	if in.BandType == "absolute" {
		if in.BandValue <= 0 || in.BandValue > 1 {
			return nil, bad("absolute band must be between 0 and 100 percentage points")
		}
	} else if in.BandValue <= 0 || in.BandValue > 10 {
		return nil, bad("relative band must be between 0 and 1000 percent")
	}
	if in.MinTrade < 0 || math.IsNaN(in.MinTrade) {
		return nil, bad("minimum trade size must not be negative")
	}
	if in.CostBps < 0 || in.CostBps > 500 {
		return nil, bad("cost estimate must be between 0 and 500 basis points")
	}
	if len(in.Targets) == 0 {
		return nil, bad("at least one target weight is required")
	}
	seen := map[string]bool{}
	sum := 0.0
	for i := range in.Targets {
		t := &in.Targets[i]
		if seen[t.InstrumentID] {
			return nil, bad("each instrument may appear only once in target weights")
		}
		seen[t.InstrumentID] = true
		if t.Weight < 0 || math.IsNaN(t.Weight) || t.Weight > 1 {
			return nil, bad("target weights must be between 0%% and 100%%")
		}
		inst, err := s.Store.GetInstrument(ctx, t.InstrumentID)
		if errors.Is(err, store.ErrNotFound) {
			return nil, bad("a target instrument no longer exists")
		}
		if err != nil {
			return nil, err
		}
		if inst.Kind == "cash" && inst.Currency != p.BaseCurrency {
			return nil, bad("a cash target must match the portfolio base currency (%s)", p.BaseCurrency)
		}
		sum += t.Weight
	}
	if math.Abs(sum-1) > 0.001 {
		return nil, bad("target weights must sum to 100%% (currently %.2f%%)", sum*100)
	}
	for i := range in.Targets {
		in.Targets[i].Weight /= sum
	}
	for i := range in.Constraints {
		c := &in.Constraints[i]
		switch c.Dimension {
		case "region", "country", "sector", "company":
		default:
			return nil, bad("constraint dimension must be region, country, sector or company")
		}
		c.Label = strings.TrimSpace(c.Label)
		if c.Label == "" {
			return nil, bad("every exposure constraint needs a label")
		}
		if c.MinWeight == nil && c.MaxWeight == nil {
			return nil, bad("constraint for %s needs a minimum or maximum", c.Label)
		}
		for _, v := range []*float64{c.MinWeight, c.MaxWeight} {
			if v != nil && (*v < 0 || *v > 1 || math.IsNaN(*v)) {
				return nil, bad("constraint weights must be between 0%% and 100%%")
			}
		}
		if c.MinWeight != nil && c.MaxWeight != nil && *c.MinWeight > *c.MaxWeight {
			return nil, bad("constraint for %s has minimum above maximum", c.Label)
		}
		c.ID = ""
	}
	return s.Store.SavePolicy(ctx, in)
}

// unionItems returns portfolio holdings plus target-only instruments (weight 0).
func (s *Service) unionItems(ctx context.Context, p *model.Portfolio, policy *model.RebalancePolicy) ([]weightedInstrument, error) {
	items := portfolioItems(p)
	index := map[string]int{}
	for i, it := range items {
		index[it.Instrument.ID] = i
	}
	for _, t := range policy.Targets {
		if _, ok := index[t.InstrumentID]; ok {
			continue
		}
		inst, err := s.Store.GetInstrument(ctx, t.InstrumentID)
		if err != nil {
			return nil, err
		}
		items = append(items, weightedInstrument{Instrument: *inst, Weight: 0})
		index[t.InstrumentID] = len(items) - 1
	}
	return items, nil
}

type RebalanceCheckResponse struct {
	Currency string `json:"currency"`
	analytics.RebalanceCheckResult
	TargetGuardrails       []analytics.ConstraintEvaluation `json:"targetGuardrails"`
	CurrentGuardrails      []analytics.ConstraintEvaluation `json:"currentGuardrails"`
	TargetExposureWarnings []string                         `json:"targetExposureWarnings"`
}

func (s *Service) RebalanceCheck(ctx context.Context, portfolioID string, value float64) (*RebalanceCheckResponse, error) {
	p, err := s.Store.GetPortfolio(ctx, portfolioID)
	if err != nil {
		return nil, err
	}
	policy, err := s.GetPolicy(ctx, portfolioID)
	if err != nil {
		return nil, err
	}
	if value <= 0 {
		value = p.InitialCapital
	}
	items, err := s.unionItems(ctx, p, policy)
	if err != nil {
		return nil, err
	}
	assets, err := s.loadAssetSeries(ctx, items, p.BaseCurrency)
	if err != nil {
		return nil, err
	}
	check, err := analytics.ComputeRebalanceCheck(analytics.RebalanceCheckInput{
		Assets: assets, Targets: policy.Targets, Schedule: policy.Schedule, BandType: policy.BandType,
		BandValue: policy.BandValue, MinTrade: policy.MinTrade, CostBps: policy.CostBps, Value: value,
	}, p.BaseCurrency)
	if err != nil {
		return nil, &ValidationError{Message: err.Error()}
	}
	resp := &RebalanceCheckResponse{
		Currency: p.BaseCurrency, RebalanceCheckResult: check,
		TargetGuardrails:       make([]analytics.ConstraintEvaluation, 0),
		CurrentGuardrails:      make([]analytics.ConstraintEvaluation, 0),
		TargetExposureWarnings: make([]string, 0),
	}
	if len(policy.Constraints) > 0 {
		currentExp, err := s.Exposure(ctx, portfolioID)
		if err != nil {
			return nil, err
		}
		targetWeights := map[string]float64{}
		for _, t := range policy.Targets {
			targetWeights[t.InstrumentID] = t.Weight
		}
		targetExp, err := s.exposureForWeights(ctx, targetWeights, p.BaseCurrency)
		if err != nil {
			return nil, err
		}
		resp.CurrentGuardrails = analytics.EvaluateConstraints(currentExp.Dimensions, policy.Constraints)
		resp.TargetGuardrails = analytics.EvaluateConstraints(targetExp.Dimensions, policy.Constraints)
		resp.TargetExposureWarnings = targetExp.Warnings
	}
	return resp, nil
}

type SimulationRequest struct {
	From string `json:"from"`
	To   string `json:"to"`
}

type SimulationResponse struct {
	Currency     string  `json:"currency"`
	InitialValue float64 `json:"initialValue"`
	analytics.SimulationResult
}

func (s *Service) SimulateRebalance(ctx context.Context, portfolioID string, req SimulationRequest) (*SimulationResponse, error) {
	p, err := s.Store.GetPortfolio(ctx, portfolioID)
	if err != nil {
		return nil, err
	}
	policy, err := s.GetPolicy(ctx, portfolioID)
	if err != nil {
		return nil, err
	}
	if req.From != "" {
		if _, err := analytics.ParseDate(req.From); err != nil {
			return nil, bad("from must be YYYY-MM-DD")
		}
	}
	if req.To != "" {
		if _, err := analytics.ParseDate(req.To); err != nil {
			return nil, bad("to must be YYYY-MM-DD")
		}
	}
	if req.From != "" && req.To != "" && req.From > req.To {
		return nil, bad("from must not be after to")
	}
	items, err := s.unionItems(ctx, p, policy)
	if err != nil {
		return nil, err
	}
	assets, err := s.loadAssetSeries(ctx, items, p.BaseCurrency)
	if err != nil {
		return nil, err
	}
	initial := p.InitialCapital
	if initial <= 0 {
		initial = 100000
	}
	sim, err := analytics.SimulateRebalancing(analytics.SimulationInput{
		Assets: assets, Targets: policy.Targets, BaseCurrency: p.BaseCurrency, Schedule: policy.Schedule,
		BandType: policy.BandType, BandValue: policy.BandValue, CostBps: policy.CostBps,
		From: req.From, To: req.To, InitialValue: initial,
	})
	if err != nil {
		return nil, &ValidationError{Message: err.Error()}
	}
	return &SimulationResponse{Currency: p.BaseCurrency, InitialValue: initial, SimulationResult: sim}, nil
}
