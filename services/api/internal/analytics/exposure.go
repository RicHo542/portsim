package analytics

import (
	"fmt"
	"math"
	"sort"
	"strings"

	"portsim/api/internal/model"
)

type ExposureHolding struct {
	Instrument model.Instrument
	Weight     float64
	Snapshot   *model.ETFSnapshot
}

type ExposureContributor struct {
	InstrumentID string  `json:"instrumentId"`
	Symbol       string  `json:"symbol"`
	Name         string  `json:"name"`
	Weight       float64 `json:"weight"`
}

type ExposureRow struct {
	Label        string                `json:"label"`
	Weight       float64               `json:"weight"`
	Contributors []ExposureContributor `json:"contributors,omitempty"`
}

type ExposureDimension struct {
	Coverage      float64       `json:"coverage"`
	UnknownWeight float64       `json:"unknownWeight"`
	Rows          []ExposureRow `json:"rows"`
}

type SnapshotInfo struct {
	InstrumentID     string  `json:"instrumentId"`
	Symbol           string  `json:"symbol"`
	Name             string  `json:"name"`
	AsOfDate         string  `json:"asOfDate,omitempty"`
	Source           string  `json:"source,omitempty"`
	HoldingsCoverage float64 `json:"holdingsCoverage"`
	PortfolioWeight  float64 `json:"portfolioWeight"`
}

type ExposureResult struct {
	TotalWeight    float64                      `json:"totalWeight"`
	InvestedWeight float64                      `json:"investedWeight"`
	CashWeight     float64                      `json:"cashWeight"`
	Dimensions     map[string]ExposureDimension `json:"dimensions"`
	Snapshots      []SnapshotInfo               `json:"snapshots"`
	Warnings       []string                     `json:"warnings"`
}

type exposureAccumulator struct {
	dims   map[string]map[string]float64
	labels map[string]map[string]string
	cont   map[string]map[string]map[string]*ExposureContributor
}

func newExposureAccumulator() *exposureAccumulator {
	a := &exposureAccumulator{
		dims:   map[string]map[string]float64{},
		labels: map[string]map[string]string{},
		cont:   map[string]map[string]map[string]*ExposureContributor{},
	}
	for _, d := range []string{"region", "country", "sector", "company", "assetClass"} {
		a.dims[d] = map[string]float64{}
		a.labels[d] = map[string]string{}
		a.cont[d] = map[string]map[string]*ExposureContributor{}
	}
	return a
}

func (a *exposureAccumulator) add(dim, key, label string, weight float64, contributor ExposureContributor) {
	if weight <= 0 || key == "" {
		return
	}
	if label == "" {
		label = key
	}
	if _, ok := a.labels[dim][key]; !ok {
		a.labels[dim][key] = label
	} else if len(label) > len(a.labels[dim][key]) {
		a.labels[dim][key] = label
	}
	a.dims[dim][key] += weight
	byInst := a.cont[dim][key]
	if byInst == nil {
		byInst = map[string]*ExposureContributor{}
		a.cont[dim][key] = byInst
	}
	c := byInst[contributor.InstrumentID]
	if c == nil {
		c = &ExposureContributor{InstrumentID: contributor.InstrumentID, Symbol: contributor.Symbol, Name: contributor.Name}
		byInst[contributor.InstrumentID] = c
	}
	c.Weight += weight
}

func labelKey(label string) string {
	return strings.ToLower(strings.TrimSpace(label))
}

// ComputeExposure aggregates direct holdings and ETF look-through weights.
// Row weights and contributor weights are fractions of the total portfolio.
func ComputeExposure(holdings []ExposureHolding) ExposureResult {
	res := ExposureResult{
		Dimensions: map[string]ExposureDimension{},
		Snapshots:  make([]SnapshotInfo, 0),
		Warnings:   make([]string, 0),
	}
	acc := newExposureAccumulator()
	known := map[string]float64{}
	invested := 0.0
	cash := 0.0

	for _, h := range holdings {
		w := h.Weight
		if w <= 0 {
			continue
		}
		res.TotalWeight += w
		inst := h.Instrument

		if inst.Kind == "cash" {
			cash += w
			acc.add("assetClass", "cash", "Cash", w, ExposureContributor{InstrumentID: inst.ID, Symbol: inst.Symbol, Name: inst.Name, Weight: w})
			continue
		}

		invested += w
		if inst.Kind == "other" {
			// Non-ETF exchange-traded products (e.g. gold ETCs) have no
			// company-level fundamentals: count them under "Other" and leave
			// their region/country/sector/company exposure unclassified.
			acc.add("assetClass", "other", "Other", w, ExposureContributor{InstrumentID: inst.ID, Symbol: inst.Symbol, Name: inst.Name, Weight: w})
			continue
		}
		acc.add("assetClass", "equities", "Equities", w, ExposureContributor{InstrumentID: inst.ID, Symbol: inst.Symbol, Name: inst.Name, Weight: w})

		if inst.Kind == "etf" {
			if h.Snapshot == nil {
				res.Warnings = append(res.Warnings, fmt.Sprintf("%s has no composition data; its exposure is unclassified.", inst.Symbol))
				continue
			}
			snap := h.Snapshot
			res.Snapshots = append(res.Snapshots, SnapshotInfo{
				InstrumentID: inst.ID, Symbol: inst.Symbol, Name: inst.Name, AsOfDate: snap.AsOfDate,
				Source: snap.Source, HoldingsCoverage: snap.HoldingsCoverage, PortfolioWeight: w,
			})
			countriesKnown := 0.0
			countryCoverage := 0.0
			for _, e := range snap.Exposures {
				if isResidualLabel(e.Label) || e.Weight <= 0 {
					continue
				}
				switch e.Dimension {
				case "country":
					countryCoverage += e.Weight
					share := w * e.Weight
					key := labelKey(e.Label)
					acc.add("country", key, e.Label, share, ExposureContributor{InstrumentID: inst.ID, Symbol: inst.Symbol, Name: inst.Name, Weight: share})
					region := RegionForCountry(e.Label)
					if region != "Other" {
						acc.add("region", labelKey(region), region, share, ExposureContributor{InstrumentID: inst.ID, Symbol: inst.Symbol, Name: inst.Name, Weight: share})
						countriesKnown += share
					}
				case "sector":
					share := w * e.Weight
					acc.add("sector", labelKey(e.Label), e.Label, share, ExposureContributor{InstrumentID: inst.ID, Symbol: inst.Symbol, Name: inst.Name, Weight: share})
				}
			}
			known["country"] += countriesKnown
			// Region coverage is approximated by the country coverage mapped into known regions.
			// The actual known region weight is computed below from region rows.
			_ = countryCoverage

			holdingsKnown := 0.0
			for _, hd := range snap.Holdings {
				if hd.Weight <= 0 {
					continue
				}
				share := w * hd.Weight
				key := CompanyKey(hd.Name)
				acc.add("company", key, hd.Name, share, ExposureContributor{InstrumentID: inst.ID, Symbol: inst.Symbol, Name: inst.Name, Weight: share})
				holdingsKnown += share
			}
			known["company"] += holdingsKnown
			if !snap.HoldingsComplete && snap.HoldingsCoverage < 0.999 {
				res.Warnings = append(res.Warnings, fmt.Sprintf("%s company exposure covers %.0f%% of the fund (top holdings only).", inst.Symbol, snap.HoldingsCoverage*100))
			}
			// Sector known weight is tracked from sector rows directly.
			continue
		}

		// Direct stock.
		if !isResidualLabel(inst.Country) {
			share := w
			key := labelKey(inst.Country)
			acc.add("country", key, inst.Country, share, ExposureContributor{InstrumentID: inst.ID, Symbol: inst.Symbol, Name: inst.Name, Weight: share})
			region := inst.Region
			if region == "" {
				region = RegionForCountry(inst.Country)
			}
			if region != "" && region != "Other" {
				acc.add("region", labelKey(region), region, share, ExposureContributor{InstrumentID: inst.ID, Symbol: inst.Symbol, Name: inst.Name, Weight: share})
				known["region"] += share
			}
			known["country"] += share
		}
		if !isResidualLabel(inst.Sector) {
			acc.add("sector", labelKey(inst.Sector), inst.Sector, w, ExposureContributor{InstrumentID: inst.ID, Symbol: inst.Symbol, Name: inst.Name, Weight: w})
			known["sector"] += w
		}
		companyName := inst.Name
		key := inst.CompanyKey
		if key == "" {
			key = CompanyKey(companyName)
		}
		acc.add("company", key, companyName, w, ExposureContributor{InstrumentID: inst.ID, Symbol: inst.Symbol, Name: inst.Name, Weight: w})
		known["company"] += w
	}

	res.InvestedWeight = invested
	res.CashWeight = cash
	res.Warnings = uniqueStrings(res.Warnings)

	known["region"] = rowSum(acc, "region")
	known["country"] = rowSum(acc, "country")
	known["sector"] = rowSum(acc, "sector")
	known["company"] = rowSum(acc, "company")

	for _, dim := range []string{"region", "country", "sector", "company", "assetClass"} {
		rows := make([]ExposureRow, 0, len(acc.dims[dim]))
		for key, weight := range acc.dims[dim] {
			if weight <= 1e-12 {
				continue
			}
			row := ExposureRow{Label: acc.labels[dim][key], Weight: weight}
			for _, c := range acc.cont[dim][key] {
				row.Contributors = append(row.Contributors, *c)
			}
			sort.Slice(row.Contributors, func(i, j int) bool { return row.Contributors[i].Weight > row.Contributors[j].Weight })
			rows = append(rows, row)
		}
		sort.Slice(rows, func(i, j int) bool {
			if math.Abs(rows[i].Weight-rows[j].Weight) > 1e-12 {
				return rows[i].Weight > rows[j].Weight
			}
			return rows[i].Label < rows[j].Label
		})
		d := ExposureDimension{Rows: rows}
		if dim == "assetClass" {
			d.Coverage = 1
			d.UnknownWeight = 0
		} else if invested > 0 {
			d.Coverage = math.Max(0, math.Min(1, known[dim]/invested))
			d.UnknownWeight = math.Max(0, invested-known[dim])
		} else {
			d.Coverage = 1
		}
		res.Dimensions[dim] = d
	}
	return res
}

type ConstraintEvaluation struct {
	Constraint    model.ExposureConstraint `json:"constraint"`
	ActualWeight  float64                  `json:"actualWeight"`
	UnknownWeight float64                  `json:"unknownWeight"`
	Coverage      float64                  `json:"coverage"`
	Status        string                   `json:"status"` // ok, violation, unverified
	Message       string                   `json:"message"`
}

// EvaluateConstraints checks exposure guardrails against computed dimensions.
func EvaluateConstraints(dims map[string]ExposureDimension, constraints []model.ExposureConstraint) []ConstraintEvaluation {
	out := make([]ConstraintEvaluation, 0, len(constraints))
	for _, c := range constraints {
		ev := ConstraintEvaluation{Constraint: c, Coverage: 1}
		dim, ok := dims[c.Dimension]
		actual := 0.0
		if ok {
			ev.Coverage = dim.Coverage
			ev.UnknownWeight = dim.UnknownWeight
			for _, row := range dim.Rows {
				if strings.EqualFold(strings.TrimSpace(row.Label), strings.TrimSpace(c.Label)) {
					actual = row.Weight
					break
				}
			}
		}
		ev.ActualWeight = actual
		tol := 1e-6
		bounds := ""
		if c.MinWeight != nil && c.MaxWeight != nil {
			bounds = fmt.Sprintf("%.0f–%.0f%%", *c.MinWeight*100, *c.MaxWeight*100)
		} else if c.MinWeight != nil {
			bounds = fmt.Sprintf("min %.0f%%", *c.MinWeight*100)
		} else if c.MaxWeight != nil {
			bounds = fmt.Sprintf("max %.0f%%", *c.MaxWeight*100)
		}
		unknown := ev.UnknownWeight

		switch {
		case c.MaxWeight != nil && actual > *c.MaxWeight+tol:
			ev.Status = "violation"
			ev.Message = fmt.Sprintf("%s is %.1f%% (above %s).", c.Label, actual*100, bounds)
		case c.MinWeight != nil && actual+unknown < *c.MinWeight-tol:
			ev.Status = "violation"
			ev.Message = fmt.Sprintf("%s is %.1f%% and cannot reach %s even with all unclassified exposure.", c.Label, actual*100, bounds)
		case c.MinWeight != nil && actual < *c.MinWeight-tol:
			ev.Status = "unverified"
			ev.Message = fmt.Sprintf("%s is %.1f%% in classified data; %.1f%% is unclassified, so the %s floor cannot be confirmed.", c.Label, actual*100, unknown*100, bounds)
		case c.MaxWeight != nil && actual+unknown > *c.MaxWeight+tol:
			ev.Status = "unverified"
			ev.Message = fmt.Sprintf("%s is %.1f%% in classified data with %.1f%% unclassified; the %s cap cannot be confirmed.", c.Label, actual*100, unknown*100, bounds)
		default:
			ev.Status = "ok"
			ev.Message = fmt.Sprintf("%s is %.1f%% (%s).", c.Label, actual*100, bounds)
		}
		if ev.Status == "ok" && ev.Coverage < 0.999 {
			ev.Message += " Classified data supports this; full composition would confirm it."
		}
		out = append(out, ev)
	}
	return out
}

func rowSum(a *exposureAccumulator, dim string) float64 {
	sum := 0.0
	for _, v := range a.dims[dim] {
		sum += v
	}
	return sum
}

func uniqueStrings(in []string) []string {
	seen := map[string]struct{}{}
	out := make([]string, 0, len(in))
	for _, s := range in {
		if _, ok := seen[s]; ok {
			continue
		}
		seen[s] = struct{}{}
		out = append(out, s)
	}
	return out
}
