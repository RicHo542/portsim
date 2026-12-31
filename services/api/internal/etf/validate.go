package etf

import (
	"fmt"
	"math"
	"regexp"
	"strings"
	"time"

	"portsim/api/internal/model"
)

// ValidationError reports a justETF page that parsed into an inconsistent or
// incomplete snapshot. Callers treat it like any other fetch failure: the last
// good snapshot is kept and the user sees the reason as a warning.
type ValidationError struct {
	Reason string
}

func (e *ValidationError) Error() string {
	return "justETF composition rejected: " + e.Reason
}

func validationErrorf(format string, args ...any) error {
	return &ValidationError{Reason: fmt.Sprintf(format, args...)}
}

var snapshotISINRe = regexp.MustCompile(`^[A-Z0-9]{12}$`)

const (
	// justETF publishes an "Other" bucket, so country and sector weights should
	// total 100%. The tolerance only absorbs rounding.
	minExposureTotal = 0.95
	maxExposureTotal = 1.02
	maxSnapshotDate  = 24 * time.Hour
	maxHoldings      = 20
	maxWeight        = 1.0001
	minSnapshotYear  = 2000
)

// validateSnapshot checks that a parsed snapshot is complete, consistent and
// fresh enough to store, and that every table row present on the page was
// actually parsed. pageHTML is the raw profile page the snapshot came from.
func validateSnapshot(snapshot *model.ETFSnapshot, expectedISIN, pageHTML string) error {
	if snapshot == nil {
		return validationErrorf("empty snapshot")
	}
	expectedISIN = strings.ToUpper(strings.TrimSpace(expectedISIN))
	if !snapshotISINRe.MatchString(expectedISIN) {
		return validationErrorf("requested ISIN %q is not 12 alphanumeric characters", expectedISIN)
	}
	if !strings.Contains(strings.ToUpper(snapshot.SourceURL), expectedISIN) {
		return validationErrorf("source URL %q does not reference ISIN %s", snapshot.SourceURL, expectedISIN)
	}

	if snapshot.AsOfDate == "" {
		return validationErrorf("reference date missing from profile page")
	}
	asOf, err := time.Parse("2006-01-02", snapshot.AsOfDate)
	if err != nil {
		return validationErrorf("reference date %q is not YYYY-MM-DD", snapshot.AsOfDate)
	}
	if asOf.Year() < minSnapshotYear {
		return validationErrorf("reference date %s is implausibly old", snapshot.AsOfDate)
	}
	if asOf.After(time.Now().UTC().Add(maxSnapshotDate)) {
		return validationErrorf("reference date %s is in the future", snapshot.AsOfDate)
	}

	countries := make([]model.ETFExposureValue, 0)
	sectors := make([]model.ETFExposureValue, 0)
	for _, e := range snapshot.Exposures {
		label := strings.TrimSpace(e.Label)
		if label == "" {
			return validationErrorf("empty label in %s exposure", e.Dimension)
		}
		if err := validateWeight(e.Weight); err != nil {
			return validationErrorf("%s %q weight: %v", e.Dimension, label, err)
		}
		switch e.Dimension {
		case "country":
			countries = append(countries, e)
		case "sector":
			sectors = append(sectors, e)
		default:
			return validationErrorf("unknown exposure dimension %q", e.Dimension)
		}
	}
	if err := validateExposureDimension("country", "countries", countries, pageHTML); err != nil {
		return err
	}
	if err := validateExposureDimension("sector", "sectors", sectors, pageHTML); err != nil {
		return err
	}

	if len(snapshot.Holdings) > maxHoldings {
		return validationErrorf("%d holdings parsed, expected at most %d", len(snapshot.Holdings), maxHoldings)
	}
	seenRanks := map[int]bool{}
	coverage := 0.0
	for _, h := range snapshot.Holdings {
		if strings.TrimSpace(h.Name) == "" {
			return validationErrorf("holding with empty name")
		}
		if h.Rank <= 0 {
			return validationErrorf("holding %q has invalid rank %d", h.Name, h.Rank)
		}
		if seenRanks[h.Rank] {
			return validationErrorf("duplicate holding rank %d", h.Rank)
		}
		seenRanks[h.Rank] = true
		if err := validateWeight(h.Weight); err != nil {
			return validationErrorf("holding %q weight: %v", h.Name, err)
		}
		coverage += h.Weight
	}
	if coverage > maxWeight {
		return validationErrorf("holdings coverage %.4f exceeds 100%%", coverage)
	}
	if err := validateRowCount("top-holdings", "top holdings", len(snapshot.Holdings), pageHTML); err != nil {
		return err
	}
	if math.Abs(snapshot.HoldingsCoverage-coverage) > 0.001 {
		return validationErrorf("holdings coverage %.4f does not match holdings sum %.4f", snapshot.HoldingsCoverage, coverage)
	}
	return nil
}

func validateWeight(weight float64) error {
	if math.IsNaN(weight) || math.IsInf(weight, 0) {
		return fmt.Errorf("not a finite number")
	}
	if weight <= 0 {
		return fmt.Errorf("%.4f%% is not positive", weight*100)
	}
	if weight > maxWeight {
		return fmt.Errorf("%.4f%% exceeds 100%%", weight*100)
	}
	return nil
}

func validateExposureDimension(dimension, marker string, values []model.ETFExposureValue, pageHTML string) error {
	seen := map[string]bool{}
	total := 0.0
	for _, v := range values {
		key := strings.ToLower(strings.TrimSpace(v.Label))
		if seen[key] {
			return validationErrorf("duplicate %s label %q", dimension, v.Label)
		}
		seen[key] = true
		total += v.Weight
	}
	if err := validateRowCount(marker, dimension+" breakdown", len(values), pageHTML); err != nil {
		return err
	}
	if len(values) == 0 {
		return validationErrorf("no %s breakdown parsed", dimension)
	}
	if total < minExposureTotal-1e-9 || total > maxExposureTotal+1e-9 {
		return validationErrorf("%s weights total %.2f%%, expected ~100%%", dimension, total*100)
	}
	return nil
}

// validateRowCount compares parsed rows against the row markers present on the
// page. It catches rows that were skipped because a name or percentage could
// not be read.
func validateRowCount(marker, description string, parsed int, pageHTML string) error {
	expected := strings.Count(pageHTML, `data-testid="etf-holdings_`+marker+`_row"`)
	if expected == 0 {
		if parsed == 0 {
			return validationErrorf("no %s found on page", description)
		}
		return nil
	}
	if parsed != expected {
		return validationErrorf("parsed %d of %d %s rows; page structure may have changed", parsed, expected, description)
	}
	return nil
}
