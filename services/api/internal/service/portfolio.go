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

type PortfolioInput struct {
	Name                    string                `json:"name"`
	BaseCurrency            string                `json:"baseCurrency"`
	InitialCapital          float64               `json:"initialCapital"`
	MonthlyContribution     float64               `json:"monthlyContribution"`
	TargetAmount            float64               `json:"targetAmount"`
	TargetYears             int                   `json:"targetYears"`
	ProjectionLookbackYears *int                  `json:"projectionLookbackYears,omitempty"`
	ProjectionWindowMode    string                `json:"projectionWindowMode,omitempty"`
	GrowthOverrides         map[string]float64    `json:"growthOverrides"`
	Revision                int                   `json:"revision"`
	Favorite                bool                  `json:"favorite"`
	Tags                    []string              `json:"tags"`
	Holdings                []model.HoldingWeight `json:"holdings"`
}

type PortfolioMetaInput struct {
	Favorite *bool    `json:"favorite,omitempty"`
	Tags     []string `json:"tags,omitempty"`
}

func normalizeTags(in []string) ([]string, error) {
	out := make([]string, 0, len(in))
	seen := map[string]bool{}
	for _, raw := range in {
		tag := strings.Join(strings.Fields(strings.TrimSpace(raw)), " ")
		if tag == "" {
			continue
		}
		if len([]rune(tag)) > 24 {
			return nil, bad("tags must be at most 24 characters each")
		}
		key := strings.ToLower(tag)
		if seen[key] {
			continue
		}
		seen[key] = true
		out = append(out, tag)
	}
	if len(out) > 8 {
		return nil, bad("a portfolio can have at most 8 tags")
	}
	return out, nil
}

type weightedInstrument struct {
	Instrument model.Instrument
	Weight     float64
}

func (s *Service) ListPortfolios(ctx context.Context) ([]model.Portfolio, error) {
	return s.Store.ListPortfolios(ctx)
}

func (s *Service) GetPortfolio(ctx context.Context, id string) (*model.Portfolio, error) {
	return s.Store.GetPortfolio(ctx, id)
}

func (s *Service) buildPortfolio(ctx context.Context, in PortfolioInput, existing *model.Portfolio) (*model.Portfolio, error) {
	lookback, windowMode := resolveProjectionDefaults(in, existing)
	favorite, tags, err := resolvePortfolioMetadata(in, existing)
	if err != nil {
		return nil, err
	}
	p := &model.Portfolio{
		Name:                    strings.TrimSpace(in.Name),
		BaseCurrency:            strings.ToUpper(strings.TrimSpace(in.BaseCurrency)),
		InitialCapital:          in.InitialCapital,
		MonthlyContribution:     in.MonthlyContribution,
		TargetAmount:            in.TargetAmount,
		TargetYears:             in.TargetYears,
		ProjectionLookbackYears: lookback,
		ProjectionWindowMode:    windowMode,
		GrowthOverrides:         map[string]float64{},
		Favorite:                favorite,
		Tags:                    tags,
	}
	if existing != nil {
		p.ID = existing.ID
		p.Revision = in.Revision
	}
	if err := validatePortfolioFields(p); err != nil {
		return nil, err
	}

	holdings, validIDs, err := s.resolvePortfolioHoldings(ctx, in.Holdings, p.BaseCurrency)
	if err != nil {
		return nil, err
	}
	overrides, err := sanitizeGrowthOverrides(in.GrowthOverrides, validIDs)
	if err != nil {
		return nil, err
	}
	p.Holdings = holdings
	p.GrowthOverrides = overrides
	return p, nil
}

// resolveProjectionDefaults applies the "10-year common window" defaults for
// new portfolios while preserving an existing portfolio's saved policy when a
// caller omits these fields.
func resolveProjectionDefaults(in PortfolioInput, existing *model.Portfolio) (lookback int, windowMode string) {
	lookback = 10
	windowMode = analytics.WindowModeCommon
	if existing != nil {
		lookback = existing.ProjectionLookbackYears
		windowMode = existing.ProjectionWindowMode
	}
	if in.ProjectionLookbackYears != nil {
		lookback = *in.ProjectionLookbackYears
	}
	if in.ProjectionWindowMode != "" {
		windowMode = in.ProjectionWindowMode
	}
	if windowMode == "" {
		windowMode = analytics.WindowModePerHolding
	}
	return lookback, windowMode
}

// resolvePortfolioMetadata preserves favourite/tags when a caller omits them
// on update, so partial payloads cannot accidentally clear presentation data.
func resolvePortfolioMetadata(in PortfolioInput, existing *model.Portfolio) (favorite bool, tags []string, err error) {
	favorite = in.Favorite
	if existing != nil && in.Tags == nil {
		favorite = existing.Favorite
		tags = existing.Tags
	} else if in.Tags != nil {
		tags, err = normalizeTags(in.Tags)
		if err != nil {
			return false, nil, err
		}
	} else {
		tags = []string{}
	}
	if tags == nil {
		tags = []string{}
	}
	return favorite, tags, nil
}

func validatePortfolioFields(p *model.Portfolio) error {
	if p.Name == "" {
		return bad("portfolio name is required")
	}
	if len(p.Name) > 120 {
		return bad("portfolio name must be at most 120 characters")
	}
	if p.BaseCurrency == "" {
		p.BaseCurrency = "EUR"
	}
	if !isSupportedCurrency(p.BaseCurrency) {
		return bad("base currency must be one of %s", strings.Join(SupportedCurrencies, ", "))
	}
	if p.InitialCapital < 0 || math.IsNaN(p.InitialCapital) || math.IsInf(p.InitialCapital, 0) {
		return bad("initial capital must be zero or positive")
	}
	if p.MonthlyContribution < 0 || p.TargetAmount < 0 {
		return bad("monthly contribution and target amount must not be negative")
	}
	if p.TargetYears == 0 {
		p.TargetYears = 20
	}
	if p.TargetYears < 1 || p.TargetYears > 80 {
		return bad("target duration must be between 1 and 80 years")
	}
	if p.ProjectionLookbackYears < 0 || p.ProjectionLookbackYears > 30 {
		return bad("projection lookback must be between 0 (max available) and 30 years")
	}
	if !analytics.IsValidWindowMode(p.ProjectionWindowMode) {
		return bad("projection history window must be common or per_holding")
	}
	return nil
}

// resolvePortfolioHoldings validates the requested weights, loads the matching
// instruments and normalises weights to sum exactly to one.
func (s *Service) resolvePortfolioHoldings(ctx context.Context, input []model.HoldingWeight, baseCurrency string) ([]model.PortfolioHolding, map[string]bool, error) {
	cleaned := make([]model.HoldingWeight, 0, len(input))
	seen := map[string]bool{}
	sum := 0.0
	for _, h := range input {
		if math.IsNaN(h.Weight) || math.IsInf(h.Weight, 0) || h.Weight < 0 {
			return nil, nil, bad("holding weights must be positive numbers")
		}
		if h.Weight == 0 {
			continue
		}
		if seen[h.InstrumentID] {
			return nil, nil, bad("each instrument may appear only once in the holdings")
		}
		seen[h.InstrumentID] = true
		sum += h.Weight
		cleaned = append(cleaned, h)
	}
	if len(cleaned) == 0 {
		return nil, nil, bad("a portfolio needs at least one holding")
	}
	if math.Abs(sum-1) > 0.001 {
		return nil, nil, bad("holding weights must sum to 100%% (currently %.2f%%)", sum*100)
	}

	holdings := make([]model.PortfolioHolding, 0, len(cleaned))
	validIDs := map[string]bool{}
	for _, h := range cleaned {
		inst, err := s.Store.GetInstrument(ctx, h.InstrumentID)
		if errors.Is(err, store.ErrNotFound) {
			return nil, nil, bad("an instrument in the portfolio no longer exists")
		}
		if err != nil {
			return nil, nil, err
		}
		if inst.Kind == "cash" && inst.Currency != baseCurrency {
			return nil, nil, bad("the cash line must match the portfolio base currency (%s); remove cash or choose %s", baseCurrency, inst.Currency)
		}
		validIDs[inst.ID] = true
		holdings = append(holdings, model.PortfolioHolding{Instrument: *inst, Weight: h.Weight / sum})
	}
	return holdings, validIDs, nil
}

// sanitizeGrowthOverrides keeps only overrides for held instruments and
// validates their annual rate bounds.
func sanitizeGrowthOverrides(input map[string]float64, validIDs map[string]bool) (map[string]float64, error) {
	out := map[string]float64{}
	for id, v := range input {
		if !validIDs[id] {
			continue
		}
		if math.IsNaN(v) || math.IsInf(v, 0) || v <= -1 || v > 10 {
			return nil, bad("manual growth assumptions must be greater than -100%% and at most 1000%%")
		}
		out[id] = v
	}
	return out, nil
}

func (s *Service) CreatePortfolio(ctx context.Context, in PortfolioInput) (*model.Portfolio, error) {
	if len(in.Holdings) == 0 {
		currency := strings.ToUpper(strings.TrimSpace(in.BaseCurrency))
		if currency == "" {
			currency = "EUR"
		}
		if !isSupportedCurrency(currency) {
			return nil, bad("base currency must be one of %s", strings.Join(SupportedCurrencies, ", "))
		}
		cash, err := s.Store.CashInstrument(ctx, currency)
		if err != nil {
			return nil, err
		}
		in.Holdings = []model.HoldingWeight{{InstrumentID: cash.ID, Weight: 1}}
	}
	p, err := s.buildPortfolio(ctx, in, nil)
	if err != nil {
		return nil, err
	}
	created, err := s.Store.CreatePortfolio(ctx, *p)
	if err != nil {
		return nil, err
	}
	// Create a default policy matching the initial holdings so rebalancing is usable immediately.
	defaultPolicy := model.RebalancePolicy{
		PortfolioID: created.ID, Schedule: "quarterly", BandType: "absolute", BandValue: 0.05,
		MinTrade: 0, CostBps: 10,
	}
	for _, h := range created.Holdings {
		defaultPolicy.Targets = append(defaultPolicy.Targets, model.TargetWeight{InstrumentID: h.Instrument.ID, Weight: h.Weight})
	}
	if _, err := s.Store.SavePolicy(ctx, defaultPolicy); err != nil {
		return nil, err
	}
	return created, nil
}

// policyTracksHoldings reports whether a policy's targets are still just a
// mirror of the portfolio's saved weights. Such a policy follows allocation
// edits automatically; once a user sets a distinct target mix it is preserved.
func policyTracksHoldings(policy *model.RebalancePolicy, holdings []model.PortfolioHolding) bool {
	if policy == nil || len(policy.Targets) == 0 {
		return true
	}
	if len(policy.Targets) != len(holdings) {
		return false
	}
	targets := make(map[string]float64, len(policy.Targets))
	for _, t := range policy.Targets {
		targets[t.InstrumentID] = t.Weight
	}
	for _, h := range holdings {
		w, ok := targets[h.Instrument.ID]
		if !ok || math.Abs(w-h.Weight) > 1e-4 {
			return false
		}
	}
	return true
}

func (s *Service) UpdatePortfolio(ctx context.Context, id string, in PortfolioInput) (*model.Portfolio, error) {
	existing, err := s.Store.GetPortfolio(ctx, id)
	if err != nil {
		return nil, err
	}
	if in.Revision <= 0 {
		in.Revision = existing.Revision
	}
	policyBefore, err := s.Store.GetPolicy(ctx, id)
	if err != nil {
		return nil, err
	}
	syncTargets := policyTracksHoldings(policyBefore, existing.Holdings)

	p, err := s.buildPortfolio(ctx, in, existing)
	if err != nil {
		return nil, err
	}
	updated, err := s.Store.UpdatePortfolio(ctx, *p)
	if err != nil {
		return nil, err
	}
	if syncTargets {
		policy := model.RebalancePolicy{
			PortfolioID: updated.ID, Schedule: "quarterly", BandType: "absolute", BandValue: 0.05,
			MinTrade: 0, CostBps: 10,
		}
		if policyBefore != nil {
			policy = policyBefore.Clone()
			policy.PortfolioID = updated.ID
		}
		policy.Targets = make([]model.TargetWeight, 0, len(updated.Holdings))
		for _, h := range updated.Holdings {
			policy.Targets = append(policy.Targets, model.TargetWeight{InstrumentID: h.Instrument.ID, Weight: h.Weight})
		}
		if _, err := s.Store.SavePolicy(ctx, policy); err != nil {
			return nil, err
		}
	}
	return updated, nil
}

func (s *Service) DeletePortfolio(ctx context.Context, id string) error {
	return s.Store.DeletePortfolio(ctx, id)
}

// UpdatePortfolioMeta updates favorite/tags without touching the revision so
// open drafts and analysis pages are not disturbed.
func (s *Service) UpdatePortfolioMeta(ctx context.Context, id string, in PortfolioMetaInput) (*model.Portfolio, error) {
	existing, err := s.Store.GetPortfolio(ctx, id)
	if err != nil {
		return nil, err
	}
	favorite := existing.Favorite
	if in.Favorite != nil {
		favorite = *in.Favorite
	}
	tags := existing.Tags
	if in.Tags != nil {
		tags, err = normalizeTags(in.Tags)
		if err != nil {
			return nil, err
		}
	}
	return s.Store.UpdatePortfolioMeta(ctx, id, favorite, tags)
}

func (s *Service) DuplicatePortfolio(ctx context.Context, id string) (*model.Portfolio, error) {
	original, err := s.Store.GetPortfolio(ctx, id)
	if err != nil {
		return nil, err
	}
	lookback := original.ProjectionLookbackYears
	in := PortfolioInput{
		Name: original.Name + " (copy)", BaseCurrency: original.BaseCurrency, InitialCapital: original.InitialCapital,
		MonthlyContribution: original.MonthlyContribution, TargetAmount: original.TargetAmount,
		TargetYears: original.TargetYears, ProjectionLookbackYears: &lookback,
		ProjectionWindowMode: original.ProjectionWindowMode,
		GrowthOverrides:      original.GrowthOverrides,
	}
	for _, h := range original.Holdings {
		in.Holdings = append(in.Holdings, model.HoldingWeight{InstrumentID: h.Instrument.ID, Weight: h.Weight})
	}
	created, err := s.CreatePortfolio(ctx, in)
	if err != nil {
		return nil, err
	}
	if policy, err := s.Store.GetPolicy(ctx, id); err == nil && policy != nil {
		copied := policy.Clone()
		copied.PortfolioID = created.ID
		for i := range copied.Constraints {
			copied.Constraints[i].ID = ""
		}
		if _, err := s.Store.SavePolicy(ctx, copied); err == nil {
			// Keep the copied policy; the default policy from CreatePortfolio is replaced.
		}
	}
	return created, nil
}
