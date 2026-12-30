package service

import "fmt"

type ValidationError struct {
	Message string
}

func (e *ValidationError) Error() string { return e.Message }

// ConflictError is returned when an action is valid but blocked by existing
// references, such as deleting an instrument still used by a portfolio.
type ConflictError struct {
	Message string
}

func (e *ConflictError) Error() string { return e.Message }

func bad(format string, args ...any) error {
	return &ValidationError{Message: fmt.Sprintf(format, args...)}
}

var SupportedCurrencies = []string{"EUR", "USD", "GBP", "CHF"}

func isSupportedCurrency(c string) bool {
	for _, s := range SupportedCurrencies {
		if s == c {
			return true
		}
	}
	return false
}
