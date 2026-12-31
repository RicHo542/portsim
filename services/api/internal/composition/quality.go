package composition

import "portsim/api/internal/model"

// Requirements define what counts as a satisfactory (full look-through)
// composition. Coverage is the share of the fund's NAV that is classified for
// a dimension; partial sources such as justETF top-10 lists fail the company
// threshold and therefore never stop the resolver early.
type Requirements struct {
	MinCountryCoverage float64 `json:"minCountryCoverage"`
	MinSectorCoverage  float64 `json:"minSectorCoverage"`
	MinCompanyCoverage float64 `json:"minCompanyCoverage"`
}

// DefaultRequirements asks for at least 90% classified coverage in all three
// look-through dimensions from a complete holdings list.
func DefaultRequirements() Requirements {
	return Requirements{MinCountryCoverage: 0.90, MinSectorCoverage: 0.90, MinCompanyCoverage: 0.90}
}

// Assessment describes how useful a snapshot is for look-through exposure.
type Assessment struct {
	CountryCoverage float64 `json:"countryCoverage"`
	SectorCoverage  float64 `json:"sectorCoverage"`
	CompanyCoverage float64 `json:"companyCoverage"`
	FullHoldings    bool    `json:"fullHoldings"`
	Score           float64 `json:"score"`
	Satisfied       bool    `json:"satisfied"`
}

// Assess measures coverage of a finalised snapshot. Residual "Other" buckets
// are not counted as classified; that is deliberate, matching the exposure
// view's treatment of them.
func Assess(snap model.ETFSnapshot, req Requirements) Assessment {
	a := Assessment{FullHoldings: snap.HoldingsComplete}
	for _, e := range snap.Exposures {
		if isResidualLabel(e.Label) || e.Weight <= 0 {
			continue
		}
		switch e.Dimension {
		case "country":
			a.CountryCoverage += e.Weight
		case "sector":
			a.SectorCoverage += e.Weight
		}
	}
	a.CountryCoverage = clamp01(a.CountryCoverage)
	a.SectorCoverage = clamp01(a.SectorCoverage)
	a.CompanyCoverage = clamp01(snap.HoldingsCoverage)
	a.Score = a.CountryCoverage + a.SectorCoverage + a.CompanyCoverage
	a.Satisfied = snap.HoldingsComplete &&
		a.CountryCoverage >= req.MinCountryCoverage &&
		a.SectorCoverage >= req.MinSectorCoverage &&
		a.CompanyCoverage >= req.MinCompanyCoverage
	return a
}
