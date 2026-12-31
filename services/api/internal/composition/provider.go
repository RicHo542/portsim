package composition

import (
	"context"
	"errors"
	"fmt"
)

var (
	// ErrNotListed means the provider does not cover this instrument (not its issuer).
	ErrNotListed = errors.New("not listed by provider")
	// ErrUnavailable means the provider exists but could not be reached or refused access.
	ErrUnavailable = errors.New("provider unavailable")
	// ErrParse means the provider answered but the response could not be understood.
	ErrParse = errors.New("invalid provider response")
)

// ProviderError carries the provider name and a classification of the failure.
type ProviderError struct {
	Provider string
	Kind     error
	Reason   string
}

func (e *ProviderError) Error() string {
	if e.Reason == "" {
		return fmt.Sprintf("%s: %v", e.Provider, e.Kind)
	}
	return fmt.Sprintf("%s: %v: %s", e.Provider, e.Kind, e.Reason)
}

func (e *ProviderError) Unwrap() error { return e.Kind }

func NotListed(provider, reason string) error {
	return &ProviderError{Provider: provider, Kind: ErrNotListed, Reason: reason}
}

func Unavailable(provider, reason string) error {
	return &ProviderError{Provider: provider, Kind: ErrUnavailable, Reason: reason}
}

func ParseError(provider, reason string) error {
	return &ProviderError{Provider: provider, Kind: ErrParse, Reason: reason}
}

// Provider is one composition source. Fetch must honour ctx and must not write
// to shared state; providers may cache read-only lookup indexes internally.
type Provider interface {
	Name() string
	Fetch(ctx context.Context, req Request) (*Fragment, error)
}

// NoCompositionError is returned when every configured provider failed.
type NoCompositionError struct {
	Attempts []Attempt
}

func (e *NoCompositionError) Error() string {
	return fmt.Sprintf("no composition provider could resolve the fund (%d providers tried)", len(e.Attempts))
}
