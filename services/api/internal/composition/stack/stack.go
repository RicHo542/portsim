// Package stack wires the default composition provider waterfall: issuer full
// holdings first, then justETF partial data as the last resort.
package stack

import (
	"log/slog"
	"net/http"

	"portsim/api/internal/composition"
	"portsim/api/internal/composition/providers/amundi"
	"portsim/api/internal/composition/providers/invesco"
	"portsim/api/internal/composition/providers/ishares"
	"portsim/api/internal/composition/providers/justetf"
	"portsim/api/internal/composition/providers/spdr"
	"portsim/api/internal/composition/providers/vanguard"
	"portsim/api/internal/composition/providers/xtrackers"
	"portsim/api/internal/etf"
)

// New builds the default resolver for Portsim.
func New(etfClient *etf.Client, logger *slog.Logger) *composition.Resolver {
	client := &http.Client{} // per-provider contexts impose the timeout
	opts := []composition.Option{
		composition.WithProviders(
			ishares.New(client),
			xtrackers.New(client),
			vanguard.New(client),
			amundi.New(client),
			spdr.New(client),
			invesco.New(client),
			justetf.New(etfClient),
		),
	}
	if logger != nil {
		opts = append(opts, composition.WithLogger(logger))
	}
	return composition.NewResolver(opts...)
}
