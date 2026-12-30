package service

import (
	"context"
	"strings"

	"portsim/api/internal/analytics"
	"portsim/api/internal/model"
)

func (s *Service) loadAssetSeries(ctx context.Context, items []weightedInstrument, base string) ([]analytics.AssetSeries, error) {
	if !isSupportedCurrency(base) {
		return nil, bad("unsupported analysis currency %s", base)
	}
	out := make([]analytics.AssetSeries, 0, len(items))
	for _, it := range items {
		in := it.Instrument
		asset := analytics.AssetSeries{Instrument: in, Weight: it.Weight}
		if in.Kind != "cash" {
			bars, err := s.Store.GetBars(ctx, in.ID)
			if err != nil {
				return nil, err
			}
			if len(bars) == 0 {
				return nil, bad("No price history is available for %s. Refresh data on the Data page.", in.Symbol)
			}
			asset.Bars = bars
		}
		if in.Currency != base {
			fx, err := s.Store.GetFXRates(ctx, base, in.Currency)
			if err != nil {
				return nil, err
			}
			if len(fx) == 0 {
				return nil, bad("No FX history is available for %s→%s. Refresh market data for %s on the Data page.", in.Currency, base, in.Symbol)
			}
			asset.FX = fx
		}
		out = append(out, asset)
	}
	return out, nil
}

func (s *Service) loadExposureHoldings(ctx context.Context, items []weightedInstrument) ([]analytics.ExposureHolding, error) {
	out := make([]analytics.ExposureHolding, 0, len(items))
	for _, it := range items {
		if it.Weight <= 0 {
			continue
		}
		eh := analytics.ExposureHolding{Instrument: it.Instrument, Weight: it.Weight}
		if it.Instrument.Kind == "etf" {
			snap, err := s.Store.GetLatestSnapshot(ctx, it.Instrument.ID)
			if err != nil {
				return nil, err
			}
			eh.Snapshot = snap
		}
		out = append(out, eh)
	}
	return out, nil
}

func portfolioItems(p *model.Portfolio) []weightedInstrument {
	items := make([]weightedInstrument, 0, len(p.Holdings))
	for _, h := range p.Holdings {
		items = append(items, weightedInstrument{Instrument: h.Instrument, Weight: h.Weight})
	}
	return items
}

type PerformanceRequest struct {
	Range          string
	From           string
	To             string
	Mode           string
	Schedule       string
	InitialCapital float64
	BaseCurrency   string // optional; used by comparison
}

type PerformanceResponse struct {
	Currency       string  `json:"currency"`
	InitialCapital float64 `json:"initialCapital"`
	analytics.PerformanceResult
}

func normalizeSchedule(schedule string) string {
	switch schedule {
	case "monthly", "quarterly", "semiannual", "annual":
		return schedule
	default:
		return "quarterly"
	}
}

func (s *Service) Performance(ctx context.Context, id string, req PerformanceRequest) (*PerformanceResponse, error) {
	p, err := s.Store.GetPortfolio(ctx, id)
	if err != nil {
		return nil, err
	}
	base := p.BaseCurrency
	if req.BaseCurrency != "" {
		base = strings.ToUpper(req.BaseCurrency)
	}
	items := portfolioItems(p)
	assets, err := s.loadAssetSeries(ctx, items, base)
	if err != nil {
		return nil, err
	}
	initial := req.InitialCapital
	if initial <= 0 {
		initial = 10000
	}
	mode := req.Mode
	if mode != "rebalanced" {
		mode = "buy_and_hold"
	}
	schedule := ""
	if mode == "rebalanced" {
		if req.Schedule == "" {
			req.Schedule = "annual"
		}
		schedule = normalizeSchedule(req.Schedule)
	}
	perf, err := analytics.ComputePerformance(analytics.PerformanceInput{
		Assets: assets, BaseCurrency: base, InitialCapital: initial, Range: strings.ToUpper(req.Range),
		From: req.From, To: req.To, Mode: mode, Schedule: schedule,
	})
	if err != nil {
		return nil, &ValidationError{Message: err.Error()}
	}
	return &PerformanceResponse{Currency: base, InitialCapital: initial, PerformanceResult: perf}, nil
}

func (s *Service) Exposure(ctx context.Context, id string) (analytics.ExposureResult, error) {
	p, err := s.Store.GetPortfolio(ctx, id)
	if err != nil {
		return analytics.ExposureResult{}, err
	}
	items := portfolioItems(p)
	holdings, err := s.loadExposureHoldings(ctx, items)
	if err != nil {
		return analytics.ExposureResult{}, err
	}
	return analytics.ComputeExposure(holdings), nil
}

func (s *Service) exposureForWeights(ctx context.Context, weights map[string]float64, base string) (analytics.ExposureResult, error) {
	items := make([]weightedInstrument, 0, len(weights))
	for id, w := range weights {
		if w <= 0 {
			continue
		}
		in, err := s.Store.GetInstrument(ctx, id)
		if err != nil {
			return analytics.ExposureResult{}, err
		}
		items = append(items, weightedInstrument{Instrument: *in, Weight: w})
	}
	holdings, err := s.loadExposureHoldings(ctx, items)
	if err != nil {
		return analytics.ExposureResult{}, err
	}
	return analytics.ComputeExposure(holdings), nil
}
