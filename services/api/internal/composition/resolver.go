package composition

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"portsim/api/internal/model"
)

// Resolver runs providers in priority order and returns the first fragment
// that satisfies the quality requirements. If none satisfies, it returns the
// best valid candidate seen so far (possibly partial). A provider failure never
// aborts the pipeline.
type Resolver struct {
	providers    []Provider
	requirements Requirements
	timeout      time.Duration
	logger       *slog.Logger
}

type Option func(*Resolver)

func WithProviders(ps ...Provider) Option {
	return func(r *Resolver) {
		for _, p := range ps {
			if p != nil {
				r.providers = append(r.providers, p)
			}
		}
	}
}

func WithRequirements(req Requirements) Option {
	return func(r *Resolver) { r.requirements = req }
}

func WithProviderTimeout(d time.Duration) Option {
	return func(r *Resolver) {
		if d > 0 {
			r.timeout = d
		}
	}
}

func WithLogger(l *slog.Logger) Option {
	return func(r *Resolver) { r.logger = l }
}

// NewResolver builds a resolver with sensible defaults: 90% coverage in all
// look-through dimensions and a 30s timeout per provider.
func NewResolver(opts ...Option) *Resolver {
	r := &Resolver{
		requirements: DefaultRequirements(),
		timeout:      30 * time.Second,
	}
	for _, opt := range opts {
		opt(r)
	}
	return r
}

// Resolve executes the provider pipeline for one instrument.
func (r *Resolver) Resolve(ctx context.Context, req Request) (Resolution, error) {
	if r == nil || len(r.providers) == 0 {
		return Resolution{}, errors.New("no composition providers configured")
	}
	res := Resolution{Attempts: make([]Attempt, 0, len(r.providers)+1)}
	var best *modelResolution

	for _, p := range r.providers {
		if ctx.Err() != nil {
			return res, ctx.Err()
		}
		start := time.Now()
		pctx := ctx
		var cancel context.CancelFunc
		if r.timeout > 0 {
			pctx, cancel = context.WithTimeout(ctx, r.timeout)
		}
		frag, err := p.Fetch(pctx, req)
		if cancel != nil {
			cancel()
		}
		elapsed := time.Since(start)

		if err != nil {
			outcome, detail := classifyError(err)
			attempt := Attempt{Provider: p.Name(), Outcome: outcome, Detail: detail, Duration: elapsed}
			res.Attempts = append(res.Attempts, attempt)
			r.logAttempt(ctx, req, attempt)
			continue
		}
		snapshot, ferr := Finalize(frag)
		if ferr != nil {
			attempt := Attempt{Provider: p.Name(), Outcome: OutcomeParseError, Detail: ferr.Error(), Duration: elapsed}
			res.Attempts = append(res.Attempts, attempt)
			r.logAttempt(ctx, req, attempt)
			continue
		}
		assessment := Assess(snapshot, r.requirements)
		detail := fmt.Sprintf("country %.0f%% sector %.0f%% company %.0f%%", assessment.CountryCoverage*100, assessment.SectorCoverage*100, assessment.CompanyCoverage*100)
		if len(frag.Warnings) > 0 {
			detail += "; " + joinWarnings(frag.Warnings)
		}
		attempt := Attempt{Provider: p.Name(), Outcome: OutcomeCandidate, Detail: detail, Duration: elapsed}
		if assessment.Satisfied {
			attempt.Outcome = OutcomeSelected
			res.Attempts = append(res.Attempts, attempt)
			r.logAttempt(ctx, req, attempt)
			return Resolution{Snapshot: snapshot, Assessment: assessment, Satisfied: true, Attempts: res.Attempts}, nil
		}
		res.Attempts = append(res.Attempts, attempt)
		r.logAttempt(ctx, req, attempt)
		if best == nil || betterCandidate(snapshot, assessment, best.snapshot, best.assessment) {
			best = &modelResolution{snapshot: snapshot, assessment: assessment}
		}
	}

	if best != nil {
		return Resolution{Snapshot: best.snapshot, Assessment: best.assessment, Satisfied: false, Attempts: res.Attempts}, nil
	}
	return res, &NoCompositionError{Attempts: res.Attempts}
}

type modelResolution struct {
	snapshot   model.ETFSnapshot
	assessment Assessment
}

func betterCandidate(snapA model.ETFSnapshot, aA Assessment, snapB model.ETFSnapshot, aB Assessment) bool {
	if aA.Score > aB.Score+1e-9 {
		return true
	}
	if aA.Score+1e-9 < aB.Score {
		return false
	}
	if aA.FullHoldings != aB.FullHoldings {
		return aA.FullHoldings
	}
	return snapA.AsOfDate > snapB.AsOfDate
}

func classifyError(err error) (AttemptOutcome, string) {
	switch {
	case errors.Is(err, context.DeadlineExceeded):
		return OutcomeTimeout, err.Error()
	case errors.Is(err, ErrNotListed):
		return OutcomeNotListed, err.Error()
	case errors.Is(err, ErrParse):
		return OutcomeParseError, err.Error()
	default:
		return OutcomeUnavailable, err.Error()
	}
}

func (r *Resolver) logAttempt(ctx context.Context, req Request, a Attempt) {
	if r.logger == nil {
		return
	}
	level := slog.LevelDebug
	if a.Outcome == OutcomeSelected {
		level = slog.LevelInfo
	}
	r.logger.Log(ctx, level, "composition provider attempt",
		"symbol", req.Instrument.Symbol, "isin", req.Instrument.ISIN,
		"provider", a.Provider, "outcome", a.Outcome, "detail", a.Detail, "duration", a.Duration)
}

func joinWarnings(warnings []string) string {
	out := ""
	for i, w := range warnings {
		if i > 0 {
			out += "; "
		}
		out += w
	}
	return out
}
