package composition

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"portsim/api/internal/model"
)

func fullFragment() *Fragment {
	return &Fragment{
		Source:       "ishares",
		SourceURL:    "https://example.test/holdings",
		AsOfDate:     "2026-12-30",
		FundName:     "Test World ETF",
		FullHoldings: true,
		Holdings: []Holding{
			{Name: "Apple", ISIN: "US0378331005", Weight: 0.60, Country: "US", Sector: "Information Technology", AssetClass: "Equity", Currency: "USD"},
			{Name: "SAP", ISIN: "DE0007164600", Weight: 0.38, Country: "DE", Sector: "Information Technology", AssetClass: "Equity", Currency: "EUR"},
			{Name: "Cash", Weight: 0.01, AssetClass: "Cash", Currency: "USD"},
			{Name: "Future", Weight: 0.01, AssetClass: "Futures", Currency: "USD"},
		},
	}
}

func TestFinalizeFullHoldingsDerivesExposures(t *testing.T) {
	snap, err := Finalize(fullFragment())
	if err != nil {
		t.Fatalf("Finalize: %v", err)
	}
	if !snap.HoldingsComplete {
		t.Fatal("HoldingsComplete should be true")
	}
	if len(snap.Holdings) != 2 {
		t.Fatalf("cash/derivatives must be excluded from holdings, got %d rows", len(snap.Holdings))
	}
	if snap.Holdings[0].Name != "Apple" || snap.Holdings[0].Rank != 1 {
		t.Fatalf("holdings not sorted/ranked: %+v", snap.Holdings)
	}
	if snap.Holdings[0].Country != "United States" || snap.Holdings[0].Sector != "Technology" {
		t.Fatalf("holdings not normalised: %+v", snap.Holdings[0])
	}
	if snap.Holdings[1].Country != "Germany" {
		t.Fatalf("ISO country not normalised: %+v", snap.Holdings[1])
	}
	var us, de, tech float64
	for _, e := range snap.Exposures {
		switch {
		case e.Dimension == "country" && e.Label == "United States":
			us = e.Weight
		case e.Dimension == "country" && e.Label == "Germany":
			de = e.Weight
		case e.Dimension == "sector" && e.Label == "Technology":
			tech = e.Weight
		}
	}
	if us < 0.5999 || us > 0.6001 || de < 0.3799 || de > 0.3801 || tech < 0.9799 || tech > 0.9801 {
		t.Fatalf("derived exposures wrong: US=%v DE=%v tech=%v; %+v", us, de, tech, snap.Exposures)
	}
	if snap.HoldingsCoverage < 0.9799 || snap.HoldingsCoverage > 0.9801 {
		t.Fatalf("holdings coverage = %v, want 0.98 (cash/derivatives excluded)", snap.HoldingsCoverage)
	}
	a := Assess(snap, DefaultRequirements())
	if !a.Satisfied {
		t.Fatalf("full classified snapshot should satisfy requirements: %+v", a)
	}
	if a.CountryCoverage < 0.979 || a.CompanyCoverage < 0.979 {
		t.Fatalf("assessment coverage wrong: %+v", a)
	}
}

func TestFinalizePartialKeepsExposuresAndFailsSatisfaction(t *testing.T) {
	frag := &Fragment{
		Source:       "justetf",
		AsOfDate:     "2026-06-01",
		FullHoldings: false,
		Holdings: []Holding{
			{Name: "Apple", Weight: 0.05},
			{Name: "Microsoft", Weight: 0.04},
		},
		Exposures: []model.ETFExposureValue{
			{Dimension: "country", Label: "United States", Weight: 0.60},
			{Dimension: "country", Label: "Other", Weight: 0.40},
			{Dimension: "sector", Label: "Information Technology", Weight: 0.50},
			{Dimension: "sector", Label: "Other", Weight: 0.50},
		},
	}
	snap, err := Finalize(frag)
	if err != nil {
		t.Fatalf("Finalize: %v", err)
	}
	if snap.HoldingsComplete {
		t.Fatal("partial snapshot must not be marked complete")
	}
	a := Assess(snap, DefaultRequirements())
	if a.Satisfied {
		t.Fatalf("top-10 fragment must not satisfy full requirements: %+v", a)
	}
	if a.CountryCoverage < 0.599 || a.CountryCoverage > 0.601 {
		t.Fatalf("country coverage = %v, want 0.60 (residual excluded)", a.CountryCoverage)
	}
	if a.SectorCoverage < 0.499 || a.SectorCoverage > 0.501 {
		t.Fatalf("sector coverage = %v, want 0.50", a.SectorCoverage)
	}
	var techFound bool
	for _, e := range snap.Exposures {
		if e.Dimension == "sector" && e.Label == "Technology" {
			techFound = true
		}
	}
	if !techFound {
		t.Fatalf("sector label was not normalised to canonical Technology: %+v", snap.Exposures)
	}
}

func TestFinalizeRejectsMalformedFragments(t *testing.T) {
	cases := []struct {
		name string
		edit func(*Fragment)
	}{
		{"missing source", func(f *Fragment) { f.Source = "" }},
		{"missing date", func(f *Fragment) { f.AsOfDate = "" }},
		{"bad date", func(f *Fragment) { f.AsOfDate = "30/12/2026" }},
		{"future date", func(f *Fragment) { f.AsOfDate = "2099-01-01" }},
		{"no holdings", func(f *Fragment) { f.Holdings = nil }},
		{"weight over 100%", func(f *Fragment) { f.Holdings[0].Weight = 1.2 }},
		{"full weights too small", func(f *Fragment) {
			f.Holdings = []Holding{{Name: "A", Weight: 0.1, Country: "US", Sector: "Technology"}}
		}},
		{"weights total above 105%", func(f *Fragment) {
			f.Holdings = []Holding{
				{Name: "A", Weight: 0.7, Country: "US", Sector: "Technology"},
				{Name: "B", Weight: 0.4, Country: "US", Sector: "Technology"},
			}
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			f := fullFragment()
			tc.edit(f)
			if _, err := Finalize(f); err == nil {
				t.Fatal("expected Finalize to reject fragment")
			}
		})
	}
}

type fakeProvider struct {
	name string
	frag *Fragment
	err  error
	used *int
}

func (f *fakeProvider) Name() string { return f.name }
func (f *fakeProvider) Fetch(ctx context.Context, req Request) (*Fragment, error) {
	if f.used != nil {
		*f.used++
	}
	return f.frag, f.err
}

func TestResolverStopsAtSatisfactoryProvider(t *testing.T) {
	calls := 0
	full := fullFragment()
	secondCalls := 0
	r := NewResolver(WithProviders(
		&fakeProvider{name: "first", err: NotListed("first", "nope"), used: &calls},
		&fakeProvider{name: "ishares", frag: full, used: &calls},
		&fakeProvider{name: "justetf", frag: fullFragment(), used: &secondCalls},
	))
	res, err := r.Resolve(context.Background(), Request{Instrument: model.Instrument{ISIN: "IE00TEST"}})
	if err != nil {
		t.Fatalf("Resolve: %v", err)
	}
	if !res.Satisfied || !res.Snapshot.HoldingsComplete || res.Snapshot.Source != "ishares" {
		t.Fatalf("unexpected resolution: satisfied=%v source=%q", res.Satisfied, res.Snapshot.Source)
	}
	if calls != 2 || secondCalls != 0 {
		t.Fatalf("resolver should stop after satisfactory provider: calls=%d after=%d", calls, secondCalls)
	}
	if len(res.Attempts) != 2 || res.Attempts[0].Outcome != OutcomeNotListed || res.Attempts[1].Outcome != OutcomeSelected {
		t.Fatalf("unexpected attempts: %+v", res.Attempts)
	}
}

func TestResolverFallsBackToBestPartialCandidate(t *testing.T) {
	partial := &Fragment{
		Source:       "justetf",
		AsOfDate:     "2026-12-01",
		FullHoldings: false,
		Holdings:     []Holding{{Name: "Apple", Weight: 0.05}},
		Exposures: []model.ETFExposureValue{
			{Dimension: "country", Label: "United States", Weight: 0.60},
			{Dimension: "country", Label: "Other", Weight: 0.40},
			{Dimension: "sector", Label: "Technology", Weight: 0.50},
			{Dimension: "sector", Label: "Other", Weight: 0.50},
		},
	}
	r := NewResolver(WithProviders(
		&fakeProvider{name: "ishares", err: Unavailable("ishares", "HTTP 403")},
		&fakeProvider{name: "xtrackers", err: ParseError("xtrackers", "bad sheet")},
		&fakeProvider{name: "justetf", frag: partial},
	))
	res, err := r.Resolve(context.Background(), Request{Instrument: model.Instrument{ISIN: "IE00TEST"}})
	if err != nil {
		t.Fatalf("Resolve: %v", err)
	}
	if res.Satisfied {
		t.Fatal("partial candidate must not be marked satisfied")
	}
	if res.Snapshot.Source != "justetf" {
		t.Fatalf("source = %q, want justetf", res.Snapshot.Source)
	}
	if len(res.Attempts) != 3 {
		t.Fatalf("expected 3 attempts, got %+v", res.Attempts)
	}
	if res.Attempts[0].Outcome != OutcomeUnavailable || res.Attempts[1].Outcome != OutcomeParseError || res.Attempts[2].Outcome != OutcomeCandidate {
		t.Fatalf("unexpected outcomes: %+v", res.Attempts)
	}
}

func TestResolverReturnsErrorWhenAllProvidersFail(t *testing.T) {
	r := NewResolver(WithProviders(
		&fakeProvider{name: "ishares", err: Unavailable("ishares", "down")},
		&fakeProvider{name: "justetf", err: NotListed("justetf", "unknown ISIN")},
	))
	res, err := r.Resolve(context.Background(), Request{Instrument: model.Instrument{ISIN: "IE00TEST"}})
	if err == nil {
		t.Fatal("expected error when no provider produces a snapshot")
	}
	var noComp *NoCompositionError
	if !errors.As(err, &noComp) {
		t.Fatalf("expected NoCompositionError, got %T: %v", err, err)
	}
	if len(res.Attempts) != 2 {
		t.Fatalf("expected attempts on failure, got %+v", res.Attempts)
	}
}

func TestResolverPrefersHigherScorePartial(t *testing.T) {
	weak := &Fragment{
		Source: "weak", AsOfDate: "2026-12-01",
		Holdings: []Holding{{Name: "A", Weight: 0.1}},
	}
	strong := &Fragment{
		Source: "strong", AsOfDate: "2026-11-01",
		Holdings: []Holding{{Name: "A", Weight: 0.9}},
	}
	r := NewResolver(WithProviders(
		&fakeProvider{name: "weak", frag: weak},
		&fakeProvider{name: "strong", frag: strong},
	))
	res, err := r.Resolve(context.Background(), Request{})
	if err != nil {
		t.Fatalf("Resolve: %v", err)
	}
	if res.Snapshot.Source != "strong" {
		t.Fatalf("expected highest-scoring partial, got %q", res.Snapshot.Source)
	}
}

func TestResolverTimeoutOutcome(t *testing.T) {
	slow := providerFunc(func(ctx context.Context, req Request) (*Fragment, error) {
		<-ctx.Done()
		return nil, ctx.Err()
	})
	r := NewResolver(WithProviders(providerNamed{"slow", slow}), WithProviderTimeout(10*time.Millisecond))
	res, err := r.Resolve(context.Background(), Request{})
	if err == nil {
		t.Fatal("expected failure")
	}
	if len(res.Attempts) != 1 || res.Attempts[0].Outcome != OutcomeTimeout {
		t.Fatalf("expected timeout attempt, got %+v", res.Attempts)
	}
	if !strings.Contains(res.Attempts[0].Detail, "deadline") {
		t.Fatalf("unexpected timeout detail: %q", res.Attempts[0].Detail)
	}
}

type providerFunc func(context.Context, Request) (*Fragment, error)

func (f providerFunc) Fetch(ctx context.Context, req Request) (*Fragment, error) { return f(ctx, req) }

type providerNamed struct {
	name string
	fn   providerFunc
}

func (p providerNamed) Name() string { return p.name }
func (p providerNamed) Fetch(ctx context.Context, req Request) (*Fragment, error) {
	return p.fn(ctx, req)
}
