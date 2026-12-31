// Package amundi fetches full holdings from Amundi ETF's public product API.
// Swap-based funds publish their substitute basket rather than the index.
package amundi

import (
	"context"
	"net/http"

	"portsim/api/internal/composition"
	"portsim/api/internal/composition/providers/internal/issuerhttp"
)

const (
	name = "amundi"
	url  = "https://www.amundietf.de/mapi/ProductAPI/getProductsData"
)

var compositionFields = []string{"date", "type", "isin", "name", "weight", "currency", "sector", "countryOfRisk"}

type Provider struct {
	client *http.Client
}

func New(client *http.Client) *Provider {
	if client == nil {
		client = issuerhttp.NewClient()
	}
	return &Provider{client: client}
}

func (p *Provider) Name() string { return name }

func (p *Provider) Fetch(ctx context.Context, req composition.Request) (*composition.Fragment, error) {
	isin := composition.CleanISIN(req.Instrument.ISIN)
	if isin == "" {
		return nil, composition.NotListed(name, "instrument has no ISIN")
	}
	body := map[string]any{
		"context":         map[string]any{"countryCode": "DEU", "languageCode": "de", "userProfileName": "RETAIL"},
		"productIds":      []string{isin},
		"productType":     "PRODUCT",
		"characteristics": []string{"SHARE_MARKETING_NAME"},
		"composition":     map[string]any{"compositionFields": compositionFields},
	}
	respBody, status, err := issuerhttp.PostJSON(ctx, p.client, url, body, nil)
	if err != nil {
		return nil, composition.Unavailable(name, err.Error())
	}
	if status != http.StatusOK {
		return nil, composition.Unavailable(name, issuerhttp.DescribeStatus(status, respBody))
	}
	frag, err := parseProduct(respBody, isin)
	if err != nil {
		return nil, err
	}
	frag.SourceURL = url
	return frag, nil
}

func parseProduct(body []byte, isin string) (*composition.Fragment, error) {
	decoded, err := issuerhttp.DecodeJSON(body)
	if err != nil {
		return nil, composition.ParseError(name, "decode JSON: "+err.Error())
	}
	products, ok := issuerhttp.Map(decoded)["products"].([]any)
	if !ok {
		return nil, composition.Unavailable(name, "products missing in the answer")
	}
	if len(products) == 0 {
		return nil, composition.NotListed(name, "the product list is empty")
	}
	product := issuerhttp.Map(products[0])
	if product == nil {
		return nil, composition.Unavailable(name, "product entry is not an object")
	}
	rows, ok := issuerhttp.Map(product["composition"])["compositionData"].([]any)
	if !ok {
		return nil, composition.Unavailable(name, "composition missing in the answer")
	}
	holdings := make([]composition.Holding, 0, len(rows))
	asOf := ""
	for _, row := range rows {
		item := issuerhttp.Map(issuerhttp.Map(row)["compositionCharacteristics"])
		if item == nil {
			continue
		}
		weight, ok := issuerhttp.Number(item["weight"])
		nameText := issuerhttp.Text(item["name"])
		if !ok || weight <= 0 || nameText == "" {
			continue
		}
		if d := issuerhttp.ISODate(item["date"]); d > asOf {
			asOf = d
		}
		holdings = append(holdings, composition.Holding{
			Name:       nameText,
			Weight:     weight, // already a fraction
			ISIN:       issuerhttp.UText(item["isin"]),
			Country:    issuerhttp.UText(item["countryOfRisk"]),
			Sector:     issuerhttp.UText(item["sector"]),
			AssetClass: issuerhttp.UText(item["type"]),
			Currency:   issuerhttp.UText(item["currency"]),
		})
	}
	if len(holdings) == 0 {
		return nil, composition.ParseError(name, "no holdings parsed from composition")
	}
	if asOf == "" {
		return nil, composition.ParseError(name, "composition has no usable as-of date")
	}
	fundName := issuerhttp.UText(issuerhttp.Map(product["characteristics"])["SHARE_MARKETING_NAME"])
	return &composition.Fragment{
		Source:       name,
		AsOfDate:     asOf,
		FundName:     fundName,
		Holdings:     holdings,
		FullHoldings: true,
	}, nil
}
