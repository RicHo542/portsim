package model

import "time"

type Instrument struct {
	ID             string `json:"id"`
	Kind           string `json:"kind"`
	Symbol         string `json:"symbol"`
	Name           string `json:"name"`
	ISIN           string `json:"isin,omitempty"`
	Exchange       string `json:"exchange,omitempty"`
	Currency       string `json:"currency"`
	Provider       string `json:"provider,omitempty"`
	ProviderSymbol string `json:"providerSymbol,omitempty"`
	Region         string `json:"region,omitempty"`
	Country        string `json:"country,omitempty"`
	Sector         string `json:"sector,omitempty"`
	CompanyKey     string `json:"companyKey,omitempty"`
}

type Bar struct {
	Date     string  `json:"date"`
	Close    float64 `json:"close"`
	AdjClose float64 `json:"adjClose"`
	Volume   float64 `json:"volume"`
}

type FXRate struct {
	Date string  `json:"date"`
	Rate float64 `json:"rate"`
}

type ETFHolding struct {
	Name       string  `json:"name"`
	ISIN       string  `json:"isin,omitempty"`
	Ticker     string  `json:"ticker,omitempty"`
	Country    string  `json:"country,omitempty"`
	Sector     string  `json:"sector,omitempty"`
	AssetClass string  `json:"assetClass,omitempty"`
	Currency   string  `json:"currency,omitempty"`
	Weight     float64 `json:"weight"`
	Rank       int     `json:"rank"`
}

type ETFExposureValue struct {
	Dimension string  `json:"dimension"`
	Label     string  `json:"label"`
	Weight    float64 `json:"weight"`
}

type ETFSnapshot struct {
	ID               string             `json:"id"`
	InstrumentID     string             `json:"instrumentId"`
	AsOfDate         string             `json:"asOfDate"`
	Source           string             `json:"source"`
	SourceURL        string             `json:"sourceUrl,omitempty"`
	HoldingsCoverage float64            `json:"holdingsCoverage"`
	HoldingsComplete bool               `json:"holdingsComplete"`
	FetchedAt        time.Time          `json:"fetchedAt"`
	Holdings         []ETFHolding       `json:"holdings"`
	Exposures        []ETFExposureValue `json:"exposures"`
}

type HoldingWeight struct {
	InstrumentID string  `json:"instrumentId"`
	Weight       float64 `json:"weight"`
}

type PortfolioHolding struct {
	Instrument Instrument `json:"instrument"`
	Weight     float64    `json:"weight"`
}

type Portfolio struct {
	ID                      string             `json:"id"`
	Name                    string             `json:"name"`
	BaseCurrency            string             `json:"baseCurrency"`
	InitialCapital          float64            `json:"initialCapital"`
	MonthlyContribution     float64            `json:"monthlyContribution"`
	TargetAmount            float64            `json:"targetAmount"`
	TargetYears             int                `json:"targetYears"`
	ProjectionLookbackYears int                `json:"projectionLookbackYears"`
	ProjectionWindowMode    string             `json:"projectionWindowMode"`
	GrowthOverrides         map[string]float64 `json:"growthOverrides"`
	Revision                int                `json:"revision"`
	Favorite                bool               `json:"favorite"`
	Tags                    []string           `json:"tags"`
	Holdings                []PortfolioHolding `json:"holdings"`
	CreatedAt               time.Time          `json:"createdAt"`
	UpdatedAt               time.Time          `json:"updatedAt"`
}

type TargetWeight struct {
	InstrumentID string  `json:"instrumentId"`
	Weight       float64 `json:"weight"`
}

type ExposureConstraint struct {
	ID        string   `json:"id"`
	Dimension string   `json:"dimension"`
	Label     string   `json:"label"`
	MinWeight *float64 `json:"minWeight,omitempty"`
	MaxWeight *float64 `json:"maxWeight,omitempty"`
}

type RebalancePolicy struct {
	PortfolioID string               `json:"portfolioId"`
	Schedule    string               `json:"schedule"`
	BandType    string               `json:"bandType"`
	BandValue   float64              `json:"bandValue"`
	MinTrade    float64              `json:"minTrade"`
	CostBps     float64              `json:"costBps"`
	Targets     []TargetWeight       `json:"targets"`
	Constraints []ExposureConstraint `json:"constraints"`
}

func (p *RebalancePolicy) Clone() RebalancePolicy {
	c := *p
	c.Targets = append([]TargetWeight(nil), p.Targets...)
	c.Constraints = append([]ExposureConstraint(nil), p.Constraints...)
	return c
}
