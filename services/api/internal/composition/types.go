// Package composition resolves ETF composition data from an ordered list of
// providers (issuer full-holdings files first, partial fallbacks last).
package composition

import (
	"time"

	"portsim/api/internal/model"
)

// Request identifies the instrument whose composition should be resolved.
type Request struct {
	Instrument model.Instrument
}

// Holding is one normalised portfolio line. Weight is a fraction of the fund.
type Holding struct {
	Name       string
	ISIN       string
	Ticker     string
	Weight     float64
	Country    string
	Sector     string
	AssetClass string
	Currency   string
}

// Fragment is what a single provider could retrieve. Providers do not need to
// aggregate exposures: when FullHoldings is true the resolver derives country
// and sector rows from the classified holdings.
type Fragment struct {
	Source       string
	SourceURL    string
	AsOfDate     string
	FundName     string
	Holdings     []Holding
	Exposures    []model.ETFExposureValue
	FullHoldings bool
	Warnings     []string
}

// AttemptOutcome classifies what happened with one provider in the pipeline.
type AttemptOutcome string

const (
	OutcomeSelected    AttemptOutcome = "selected"
	OutcomeCandidate   AttemptOutcome = "candidate"
	OutcomeNotListed   AttemptOutcome = "not_listed"
	OutcomeUnavailable AttemptOutcome = "unavailable"
	OutcomeParseError  AttemptOutcome = "parse_error"
	OutcomeTimeout     AttemptOutcome = "timeout"
)

// Attempt records one provider call for diagnostics and user-facing warnings.
type Attempt struct {
	Provider string         `json:"provider"`
	Outcome  AttemptOutcome `json:"outcome"`
	Detail   string         `json:"detail,omitempty"`
	Duration time.Duration  `json:"duration"`
}

// Resolution is the outcome of running the provider pipeline. A resolution can
// be partial (Satisfied false) when no provider offered full classified
// holdings; callers should still store it if it is better than nothing.
type Resolution struct {
	Snapshot   model.ETFSnapshot
	Assessment Assessment
	Satisfied  bool
	Attempts   []Attempt
}
