package service

import (
	"context"
	"fmt"
	"time"

	"portsim/api/internal/analytics"
	"portsim/api/internal/model"
)

type seedInstrument struct {
	Symbol string
	Kind   string
	ISIN   string
	Name   string
}

var seedUniverse = []seedInstrument{
	{Symbol: "EUNL.DE", Kind: "etf", ISIN: "IE00B4L5Y983", Name: "iShares Core MSCI World UCITS ETF"},
	{Symbol: "VWCE.DE", Kind: "etf", ISIN: "IE00BK5BQT80", Name: "Vanguard FTSE All-World UCITS ETF"},
	{Symbol: "IS3N.DE", Kind: "etf", ISIN: "IE00BKM4GZ66", Name: "iShares Core MSCI EM IMI UCITS ETF"},
	{Symbol: "EXSA.DE", Kind: "etf", ISIN: "DE0002635307", Name: "iShares STOXX Europe 600 UCITS ETF"},
	{Symbol: "SAP.DE", Kind: "stock", Name: "SAP SE"},
	{Symbol: "AAPL", Kind: "stock", Name: "Apple Inc."},
}

// EnsureSeed populates an empty database with a curated demo universe, live
// price/ETF data and three example portfolios. It is a no-op once instruments exist.
func (s *Service) EnsureSeed(ctx context.Context) error {
	count, err := s.Store.CountInstruments(ctx)
	if err != nil {
		return err
	}
	if count > 0 {
		return nil
	}
	s.Logger.Info("seeding demo universe from market data providers (first start only)")

	for _, c := range SupportedCurrencies {
		if _, err := s.Store.CashInstrument(ctx, c); err != nil {
			return fmt.Errorf("create cash instrument %s: %w", c, err)
		}
	}

	added := map[string]*model.Instrument{}
	for _, si := range seedUniverse {
		callCtx, cancel := context.WithTimeout(ctx, 60*time.Second)
		in, warnings, err := s.AddInstrument(callCtx, AddInstrumentRequest{Symbol: si.Symbol, Kind: si.Kind, ISIN: si.ISIN, Name: si.Name})
		cancel()
		if err != nil {
			s.Logger.Warn("seed instrument failed", "symbol", si.Symbol, "error", err)
			continue
		}
		for _, w := range warnings {
			s.Logger.Warn("seed warning", "symbol", si.Symbol, "warning", w)
		}
		added[si.Symbol] = in
		s.Logger.Info("seeded instrument", "symbol", in.Symbol, "name", in.Name, "currency", in.Currency)
	}
	if len(added) == 0 {
		return fmt.Errorf("could not seed any instruments from market data providers")
	}
	s.seedPortfolios(ctx, added)
	return nil
}

func (s *Service) seedPortfolios(ctx context.Context, added map[string]*model.Instrument) {
	cash, err := s.Store.CashInstrument(ctx, "EUR")
	if err != nil {
		s.Logger.Warn("seed cash unavailable", "error", err)
		return
	}
	idOf := func(symbol string) string {
		if in, ok := added[symbol]; ok {
			return in.ID
		}
		return ""
	}

	type holdingSpec struct {
		id     string
		weight float64
	}
	type policyTarget struct {
		id     string
		weight float64
	}
	makePortfolio := func(name string, holdings []holdingSpec, policy *model.RebalancePolicy) {
		valid := make([]holdingSpec, 0, len(holdings))
		sum := 0.0
		for _, h := range holdings {
			if h.id != "" {
				valid = append(valid, h)
				sum += h.weight
			}
		}
		if len(valid) < 2 || sum <= 0 {
			s.Logger.Warn("skipping demo portfolio because not all instruments were seeded", "portfolio", name)
			return
		}
		lookback := 10
		in := PortfolioInput{
			Name: name, BaseCurrency: "EUR", InitialCapital: 10000, MonthlyContribution: 300,
			TargetAmount: 500000, TargetYears: 25, ProjectionLookbackYears: &lookback,
			ProjectionWindowMode: analytics.WindowModeCommon,
		}
		for _, h := range valid {
			in.Holdings = append(in.Holdings, model.HoldingWeight{InstrumentID: h.id, Weight: h.weight / sum})
		}
		p, err := s.CreatePortfolio(ctx, in)
		if err != nil {
			s.Logger.Warn("seed portfolio failed", "portfolio", name, "error", err)
			return
		}
		if policy == nil {
			return
		}
		validTargets := make([]model.TargetWeight, 0, len(policy.Targets))
		targetSum := 0.0
		for _, t := range policy.Targets {
			if t.InstrumentID == "" {
				continue
			}
			validTargets = append(validTargets, t)
			targetSum += t.Weight
		}
		if len(validTargets) == 0 || targetSum <= 0 {
			return
		}
		for i := range validTargets {
			validTargets[i].Weight /= targetSum
		}
		policy.PortfolioID = p.ID
		policy.Targets = validTargets
		if _, err := s.SavePolicy(ctx, p.ID, *policy); err != nil {
			s.Logger.Warn("seed policy failed", "portfolio", name, "error", err)
		}
	}
	minUS, maxUS := 0.30, 0.75
	maxCompany := 0.06

	makePortfolio("Global Core 80/20", []holdingSpec{
		{idOf("EUNL.DE"), 0.64}, {idOf("IS3N.DE"), 0.16}, {cash.ID, 0.20},
	}, &model.RebalancePolicy{
		Schedule: "quarterly", BandType: "absolute", BandValue: 0.05, MinTrade: 0, CostBps: 10,
		Targets: []model.TargetWeight{
			{InstrumentID: idOf("EUNL.DE"), Weight: 0.70},
			{InstrumentID: idOf("IS3N.DE"), Weight: 0.20},
			{InstrumentID: cash.ID, Weight: 0.10},
		},
		Constraints: []model.ExposureConstraint{
			{Dimension: "country", Label: "United States", MinWeight: &minUS, MaxWeight: &maxUS},
			{Dimension: "company", Label: "Apple", MaxWeight: &maxCompany},
		},
	})

	makePortfolio("World plus Europe", []holdingSpec{
		{idOf("VWCE.DE"), 0.60}, {idOf("EXSA.DE"), 0.30}, {cash.ID, 0.10},
	}, &model.RebalancePolicy{
		Schedule: "semiannual", BandType: "absolute", BandValue: 0.05, MinTrade: 0, CostBps: 10,
		Targets: []model.TargetWeight{
			{InstrumentID: idOf("VWCE.DE"), Weight: 0.65},
			{InstrumentID: idOf("EXSA.DE"), Weight: 0.25},
			{InstrumentID: cash.ID, Weight: 0.10},
		},
		Constraints: []model.ExposureConstraint{
			{Dimension: "region", Label: "Europe", MinWeight: &minUS},
		},
	})

	makePortfolio("Tech Tilt", []holdingSpec{
		{idOf("EUNL.DE"), 0.50}, {idOf("AAPL"), 0.15}, {idOf("SAP.DE"), 0.15},
		{idOf("IS3N.DE"), 0.10}, {cash.ID, 0.10},
	}, &model.RebalancePolicy{
		Schedule: "quarterly", BandType: "relative", BandValue: 0.25, MinTrade: 0, CostBps: 10,
		Targets: []model.TargetWeight{
			{InstrumentID: idOf("EUNL.DE"), Weight: 0.55},
			{InstrumentID: idOf("AAPL"), Weight: 0.12},
			{InstrumentID: idOf("SAP.DE"), Weight: 0.13},
			{InstrumentID: idOf("IS3N.DE"), Weight: 0.12},
			{InstrumentID: cash.ID, Weight: 0.08},
		},
	})
}
