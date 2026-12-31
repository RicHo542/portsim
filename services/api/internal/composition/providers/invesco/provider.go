// Package invesco fetches full holdings from Invesco's public fund holdings
// API. The file has weights and ISINs but no country or sector fields.
package invesco

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strings"

	"portsim/api/internal/composition"
	"portsim/api/internal/composition/providers/internal/issuerhttp"
)

const (
	name = "invesco"
	urlF = "https://dng-api.invesco.com/cache/v1/accounts/en_GB/shareclasses/%s/holdings/fund"
)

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
	params := url.Values{}
	params.Set("idType", "isin")
	rawURL := fmt.Sprintf(urlF, isin)
	headers := map[string]string{"Origin": "https://www.invesco.com"}
	body, status, err := issuerhttp.Get(ctx, p.client, rawURL, params, headers)
	if err != nil {
		return nil, composition.Unavailable(name, err.Error())
	}
	if status == http.StatusNotFound {
		return nil, composition.NotListed(name, "HTTP 404")
	}
	if status != http.StatusOK {
		return nil, composition.Unavailable(name, issuerhttp.DescribeStatus(status, body))
	}
	frag, err := parseHoldings(body)
	if err != nil {
		return nil, err
	}
	frag.SourceURL = rawURL + "?" + params.Encode()
	return frag, nil
}

func parseHoldings(body []byte) (*composition.Fragment, error) {
	decoded, err := issuerhttp.DecodeJSON(body)
	if err != nil {
		return nil, composition.ParseError(name, "decode JSON: "+err.Error())
	}
	top := issuerhttp.Map(decoded)
	if top == nil {
		return nil, composition.ParseError(name, "answer is not an object")
	}
	rowsVal, ok := top["holdings"]
	if !ok {
		return nil, composition.NotListed(name, "the answer has no holdings")
	}
	rows, ok := rowsVal.([]any)
	if !ok {
		return nil, composition.Unavailable(name, "holdings is not a list")
	}
	holdings := make([]composition.Holding, 0, len(rows))
	for _, rowVal := range rows {
		row := issuerhttp.Map(rowVal)
		if row == nil {
			continue
		}
		weight, ok := issuerhttp.Number(row["weight"])
		nameText := strings.TrimSpace(composition.CleanText(issuerhttp.UText(row["name"])))
		if !ok || weight <= 0 || nameText == "" {
			continue
		}
		holdings = append(holdings, composition.Holding{
			Name:     nameText,
			Weight:   weight / 100, // percent of fund
			ISIN:     issuerhttp.UText(row["isin"]),
			Currency: issuerhttp.UText(row["currency"]),
		})
	}
	if len(holdings) == 0 {
		return nil, composition.ParseError(name, "no holdings parsed from response")
	}
	asOf := issuerhttp.ISODate(top["effectiveDate"])
	if asOf == "" {
		return nil, composition.ParseError(name, "effectiveDate missing or invalid")
	}
	return &composition.Fragment{Source: name, AsOfDate: asOf, Holdings: holdings, FullHoldings: true}, nil
}
