// Package justetf adapts the existing justETF client (top-10 holdings, top-4
// countries/sectors plus residual "Other") as the last-resort composition
// provider.
package justetf

import (
	"context"

	"portsim/api/internal/composition"
	"portsim/api/internal/etf"
	"portsim/api/internal/model"
)

const name = "justetf"

type Provider struct {
	client *etf.Client
}

func New(client *etf.Client) *Provider {
	return &Provider{client: client}
}

func (p *Provider) Name() string { return name }

func (p *Provider) Fetch(ctx context.Context, req composition.Request) (*composition.Fragment, error) {
	if p == nil || p.client == nil {
		return nil, composition.Unavailable(name, "justETF client is not configured")
	}
	isin := composition.CleanISIN(req.Instrument.ISIN)
	if isin == "" {
		return nil, composition.NotListed(name, "instrument has no ISIN")
	}
	snap, err := p.client.Fetch(ctx, isin)
	if err != nil {
		return nil, composition.Unavailable(name, err.Error())
	}
	holdings := make([]composition.Holding, 0, len(snap.Holdings))
	for _, h := range snap.Holdings {
		holdings = append(holdings, composition.Holding{Name: h.Name, ISIN: h.ISIN, Weight: h.Weight})
	}
	fragment := &composition.Fragment{
		Source:       name,
		SourceURL:    snap.SourceURL,
		AsOfDate:     snap.AsOfDate,
		Holdings:     holdings,
		Exposures:    append([]model.ETFExposureValue(nil), snap.Exposures...),
		FullHoldings: false,
	}
	if snap.HoldingsCoverage > 0 {
		fragment.Warnings = append(fragment.Warnings, "justETF provides top-10 holdings and a partial country/sector breakdown only")
	}
	return fragment, nil
}
