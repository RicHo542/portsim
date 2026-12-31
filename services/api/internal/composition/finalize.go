package composition

import (
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"portsim/api/internal/model"
)

func isResidualLabel(label string) bool {
	switch strings.ToLower(strings.TrimSpace(label)) {
	case "", "other", "others", "unknown", "unclassified", "not classified", "n/a", "none":
		return true
	}
	return false
}

func validateAsOf(asOf string) error {
	asOf = strings.TrimSpace(asOf)
	if asOf == "" {
		return errors.New("missing as-of date")
	}
	parsed, err := time.Parse("2006-01-02", asOf)
	if err != nil {
		return fmt.Errorf("as-of date %q is not YYYY-MM-DD", asOf)
	}
	if parsed.Year() < 2000 {
		return fmt.Errorf("as-of date %s is implausibly old", asOf)
	}
	if parsed.After(time.Now().UTC().Add(48 * time.Hour)) {
		return fmt.Errorf("as-of date %s is in the future", asOf)
	}
	return nil
}

// Finalize normalises a provider fragment into a snapshot. For full holdings it
// derives country and sector exposure rows by aggregating the classified
// holdings; for partial fragments (justETF) it keeps the provider's aggregated
// rows and top-N holdings list. It rejects malformed weights, dates and shapes
// so a broken provider answer can never replace a good snapshot.
func Finalize(f *Fragment) (model.ETFSnapshot, error) {
	if f == nil {
		return model.ETFSnapshot{}, errors.New("empty composition fragment")
	}
	source := strings.TrimSpace(f.Source)
	if source == "" {
		return model.ETFSnapshot{}, errors.New("composition fragment has no source")
	}
	asOf := strings.TrimSpace(f.AsOfDate)
	if err := validateAsOf(asOf); err != nil {
		return model.ETFSnapshot{}, fmt.Errorf("%s composition: %w", source, err)
	}

	rawTotal := 0.0
	rawCount := 0
	included := make([]model.ETFHolding, 0, len(f.Holdings))
	for _, h := range f.Holdings {
		name := CleanText(h.Name)
		if name == "" {
			continue
		}
		if math.IsNaN(h.Weight) || math.IsInf(h.Weight, 0) || h.Weight <= 0 {
			continue
		}
		if h.Weight > 1.001 {
			return model.ETFSnapshot{}, fmt.Errorf("%s composition: holding %q weight %.4f exceeds 100%%", source, name, h.Weight*100)
		}
		rawCount++
		rawTotal += h.Weight
		assetClass := NormalizeAssetClass(h.AssetClass)
		if f.FullHoldings && IsExcludedFromLookThrough(assetClass) {
			continue
		}
		included = append(included, model.ETFHolding{
			Name:       name,
			ISIN:       CleanISIN(h.ISIN),
			Ticker:     CleanText(h.Ticker),
			Country:    NormalizeCountry(h.Country),
			Sector:     NormalizeSector(h.Sector),
			AssetClass: assetClass,
			Currency:   NormalizeCurrency(h.Currency),
			Weight:     h.Weight,
		})
	}
	if rawCount == 0 {
		return model.ETFSnapshot{}, fmt.Errorf("%s composition: no holdings with a positive weight", source)
	}
	if rawTotal > 1.05 {
		return model.ETFSnapshot{}, fmt.Errorf("%s composition: holdings weights total %.2f%% (expected ~100%%)", source, rawTotal*100)
	}
	if f.FullHoldings && rawTotal < 0.50 {
		return model.ETFSnapshot{}, fmt.Errorf("%s composition: full holdings weights total only %.2f%%", source, rawTotal*100)
	}

	sort.SliceStable(included, func(i, j int) bool {
		if math.Abs(included[i].Weight-included[j].Weight) > 1e-12 {
			return included[i].Weight > included[j].Weight
		}
		return included[i].Name < included[j].Name
	})
	for i := range included {
		included[i].Rank = i + 1
	}

	exposures, err := normalizeExposures(source, f.Exposures)
	if err != nil {
		return model.ETFSnapshot{}, err
	}
	if f.FullHoldings {
		derived := deriveExposures(included)
		// If a provider gave explicit rows for a dimension that its holdings do
		// not classify, keep those rows rather than dropping the dimension.
		exposures = mergeExposures(exposures, derived)
	}
	if len(included) == 0 && len(exposures) == 0 {
		return model.ETFSnapshot{}, fmt.Errorf("%s composition: no usable holdings or exposures", source)
	}

	coverage := 0.0
	for _, h := range included {
		coverage += h.Weight
	}
	if coverage > 1 {
		coverage = 1
	}
	return model.ETFSnapshot{
		AsOfDate:         asOf,
		Source:           source,
		SourceURL:        strings.TrimSpace(f.SourceURL),
		HoldingsCoverage: coverage,
		HoldingsComplete: f.FullHoldings,
		Holdings:         included,
		Exposures:        exposures,
	}, nil
}

func normalizeExposures(source string, in []model.ETFExposureValue) ([]model.ETFExposureValue, error) {
	if len(in) == 0 {
		return []model.ETFExposureValue{}, nil
	}
	type key struct{ dim, label string }
	merged := map[key]float64{}
	for _, e := range in {
		dim := strings.ToLower(strings.TrimSpace(e.Dimension))
		if dim != "country" && dim != "sector" {
			continue
		}
		label := strings.TrimSpace(e.Label)
		if dim == "country" {
			label = NormalizeCountry(label)
		} else {
			label = NormalizeSector(label)
		}
		if label == "" {
			continue
		}
		if math.IsNaN(e.Weight) || math.IsInf(e.Weight, 0) || e.Weight <= 0 {
			continue
		}
		if e.Weight > 1.001 {
			return nil, fmt.Errorf("%s composition: %s %q weight %.4f exceeds 100%%", source, dim, label, e.Weight*100)
		}
		merged[key{dim, label}] += e.Weight
	}
	out := make([]model.ETFExposureValue, 0, len(merged))
	for k, w := range merged {
		if w > 1.05 {
			return nil, fmt.Errorf("%s composition: %s weight for %q totals %.2f%%", source, k.dim, k.label, w*100)
		}
		out = append(out, model.ETFExposureValue{Dimension: k.dim, Label: k.label, Weight: w})
	}
	sortExposures(out)
	return out, nil
}

func deriveExposures(holdings []model.ETFHolding) []model.ETFExposureValue {
	countries := map[string]float64{}
	sectors := map[string]float64{}
	for _, h := range holdings {
		if IsExcludedFromLookThrough(h.AssetClass) {
			continue
		}
		if h.Country != "" {
			countries[h.Country] += h.Weight
		}
		if h.Sector != "" {
			sectors[h.Sector] += h.Weight
		}
	}
	out := make([]model.ETFExposureValue, 0, len(countries)+len(sectors))
	for label, w := range countries {
		if w > 0 {
			out = append(out, model.ETFExposureValue{Dimension: "country", Label: label, Weight: w})
		}
	}
	for label, w := range sectors {
		if w > 0 {
			out = append(out, model.ETFExposureValue{Dimension: "sector", Label: label, Weight: w})
		}
	}
	sortExposures(out)
	return out
}

// mergeExposures prefers derived rows for a dimension when available, falling
// back to the provider's explicit rows for dimensions full holdings cannot
// classify (for example Invesco publishes no country/sector fields at all).
func mergeExposures(explicit, derived []model.ETFExposureValue) []model.ETFExposureValue {
	derivedDims := map[string]bool{}
	for _, e := range derived {
		derivedDims[e.Dimension] = true
	}
	out := make([]model.ETFExposureValue, 0, len(derived)+len(explicit))
	out = append(out, derived...)
	for _, e := range explicit {
		if !derivedDims[e.Dimension] {
			out = append(out, e)
		}
	}
	sortExposures(out)
	return out
}

func sortExposures(out []model.ETFExposureValue) {
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Dimension != out[j].Dimension {
			return out[i].Dimension < out[j].Dimension
		}
		if math.Abs(out[i].Weight-out[j].Weight) > 1e-12 {
			return out[i].Weight > out[j].Weight
		}
		return out[i].Label < out[j].Label
	})
}
