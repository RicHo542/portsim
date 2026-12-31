// Package vanguard fetches full holdings from Vanguard's German site GraphQL
// API (fund list page -> ISIN lookup -> paged holdings). Holdings are published
// at month end; lines carry no ISIN, only ticker/SEDOL/country.
package vanguard

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"

	"portsim/api/internal/composition"
	"portsim/api/internal/composition/providers/internal/issuerhttp"
)

const (
	name        = "vanguard"
	productsURL = "https://www.de.vanguard/professionell/anlageprodukte"
	graphqlURL  = "https://www.de.vanguard/gpx/graphql"
	indexTTL    = 24 * time.Hour
	maxPages    = 20
)

var (
	stateRe        = regexp.MustCompile(`(?s)<script id="serverApp-state"[^>]*>(.*?)</script>`)
	graphqlHeaders = map[string]string{
		"X-Consumer-ID": "de7",
		"Origin":        "https://www.de.vanguard",
		"Referer":       productsURL,
	}
)

const fundsQuery = `query FundsQuery($portIds: [String!]!) { funds(portIds: $portIds) { portId profile { portId fundFullName fundCurrency identifiers(altIds: ["ISIN"]) { altId altIdCode altIdValue } } } }`

const holdingsQuery = `query FundsHoldingsQuery($portIds: [String!], $securityTypes: [String!], $lastItemKey: String) {
    funds(portIds: $portIds) {
      profile {
        fundFullName
        fundCurrency
        primarySectorEquityClassification
      }
    }
    borHoldings(portIds: $portIds) {
      holdings(limit: 1500, securityTypes: $securityTypes, lastItemKey: $lastItemKey) {
        items {
          issuerName
          securityLongDescription
          gicsSectorDescription
          icbSectorDescription
          icbIndustryDescription
          marketValuePercentage
          sedol1
          quantity
          ticker
          securityType
          finalMaturity
          effectiveDate
          marketValueBaseCurrency
          bloombergIsoCountry
          couponRate
        }
        totalHoldings
        lastItemKey
      }
    }
  }`

type Provider struct {
	client *http.Client
	now    func() time.Time

	mu      sync.Mutex
	portIDs map[string]string // ISIN -> portId
	portAt  time.Time
}

func New(client *http.Client) *Provider {
	if client == nil {
		client = issuerhttp.NewClient()
	}
	return &Provider{client: client, now: time.Now}
}

func (p *Provider) Name() string { return name }

func (p *Provider) Fetch(ctx context.Context, req composition.Request) (*composition.Fragment, error) {
	isin := composition.CleanISIN(req.Instrument.ISIN)
	if isin == "" {
		return nil, composition.NotListed(name, "instrument has no ISIN")
	}
	portID, err := p.lookup(ctx, isin)
	if err != nil {
		return nil, err
	}
	if portID == "" {
		return nil, composition.NotListed(name, "not in the Vanguard fund list")
	}
	return p.fetchHoldings(ctx, isin, portID)
}

func (p *Provider) lookup(ctx context.Context, isin string) (string, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.portIDs == nil || p.now().Sub(p.portAt) > indexTTL {
		ids, err := p.fetchPortIDs(ctx)
		if err != nil {
			if p.portIDs != nil {
				return p.portIDs[isin], nil
			}
			return "", err
		}
		mapping, err := p.fetchFundMap(ctx, ids)
		if err != nil {
			if p.portIDs != nil {
				return p.portIDs[isin], nil
			}
			return "", err
		}
		p.portIDs = mapping
		p.portAt = p.now()
	}
	return p.portIDs[isin], nil
}

func (p *Provider) fetchPortIDs(ctx context.Context) ([]string, error) {
	body, status, err := issuerhttp.Get(ctx, p.client, productsURL, nil, map[string]string{"Accept": "text/html,application/xhtml+xml"})
	if err != nil {
		return nil, composition.Unavailable(name, err.Error())
	}
	if status != http.StatusOK {
		return nil, composition.Unavailable(name, issuerhttp.DescribeStatus(status, body))
	}
	m := stateRe.FindSubmatch(body)
	if m == nil {
		return nil, composition.Unavailable(name, "serverApp-state script not found")
	}
	state, err := decodeAny(m[1])
	if err != nil {
		return nil, composition.Unavailable(name, "serverApp-state is not JSON")
	}
	node := state
	for _, key := range []string{"_angular_initial_state", ":items", "root", ":items", "site-config", "portIds"} {
		node = issuerhttp.Map(node)[key]
	}
	raw, _ := node.(string)
	ids := make([]string, 0)
	for _, part := range strings.Split(raw, ",") {
		if s := strings.TrimSpace(part); s != "" {
			ids = append(ids, s)
		}
	}
	if len(ids) == 0 {
		return nil, composition.Unavailable(name, "portIds missing in the page state")
	}
	return ids, nil
}

func (p *Provider) fetchFundMap(ctx context.Context, portIDs []string) (map[string]string, error) {
	body := map[string]any{
		"operationName": "FundsQuery",
		"variables":     map[string]any{"portIds": portIDs},
		"query":         fundsQuery,
	}
	respBody, status, err := issuerhttp.PostJSON(ctx, p.client, graphqlURL, body, graphqlHeaders)
	if err != nil {
		return nil, composition.Unavailable(name, err.Error())
	}
	if status != http.StatusOK {
		return nil, composition.Unavailable(name, issuerhttp.DescribeStatus(status, respBody))
	}
	data, err := graphqlData(respBody, "FundsQuery")
	if err != nil {
		return nil, err
	}
	funds, ok := data["funds"].([]any)
	if !ok {
		return nil, composition.Unavailable(name, "funds missing in the FundsQuery answer")
	}
	out := map[string]string{}
	for _, fundVal := range funds {
		fund := issuerhttp.Map(fundVal)
		if fund == nil {
			continue
		}
		portID := issuerhttp.Text(fund["portId"])
		if portID == "" {
			continue
		}
		profile := issuerhttp.Map(fund["profile"])
		for _, idVal := range issuerhttp.List(profile["identifiers"]) {
			alt := issuerhttp.UText(issuerhttp.Map(idVal)["altIdValue"])
			if alt != "" {
				out[strings.ToUpper(alt)] = portID
			}
		}
	}
	if len(out) == 0 {
		return nil, composition.Unavailable(name, "funds list contained no identifiers")
	}
	return out, nil
}

func (p *Provider) fetchHoldings(ctx context.Context, isin, portID string) (*composition.Fragment, error) {
	var holdings []composition.Holding
	asOf := ""
	fundName := ""
	currency := ""
	var key any
	for page := 0; page < maxPages; page++ {
		variables := map[string]any{"portIds": []string{portID}, "lastItemKey": key}
		body := map[string]any{
			"operationName": "FundsHoldingsQuery",
			"variables":     variables,
			"query":         holdingsQuery,
		}
		respBody, status, err := issuerhttp.PostJSON(ctx, p.client, graphqlURL, body, graphqlHeaders)
		if err != nil {
			return nil, composition.Unavailable(name, err.Error())
		}
		if status != http.StatusOK {
			return nil, composition.Unavailable(name, issuerhttp.DescribeStatus(status, respBody))
		}
		data, err := graphqlData(respBody, "FundsHoldingsQuery")
		if err != nil {
			return nil, err
		}
		if funds := issuerhttp.List(data["funds"]); len(funds) > 0 {
			profile := issuerhttp.Map(issuerhttp.Map(funds[0])["profile"])
			if fundName == "" {
				fundName = issuerhttp.UText(profile["fundFullName"])
			}
			if currency == "" {
				currency = issuerhttp.UText(profile["fundCurrency"])
			}
		}
		blocks := issuerhttp.List(data["borHoldings"])
		if len(blocks) == 0 {
			return nil, composition.ParseError(name, "holdings block missing in the answer")
		}
		block := issuerhttp.Map(issuerhttp.Map(blocks[0])["holdings"])
		if block == nil {
			return nil, composition.ParseError(name, "holdings path missing in the answer")
		}
		items, ok := block["items"].([]any)
		if !ok {
			return nil, composition.ParseError(name, "holdings items missing in the answer")
		}
		for _, itemVal := range items {
			item := issuerhttp.Map(itemVal)
			if item == nil {
				continue
			}
			weight, ok := issuerhttp.Number(item["marketValuePercentage"])
			if !ok || weight <= 0 {
				continue
			}
			name := issuerhttp.Text(item["issuerName"])
			if name == "" {
				name = issuerhttp.Text(item["securityLongDescription"])
			}
			if name == "" {
				continue
			}
			if d := issuerhttp.ISODate(item["effectiveDate"]); d > asOf {
				asOf = d
			}
			sector := issuerhttp.UText(item["gicsSectorDescription"])
			if sector == "" {
				sector = issuerhttp.UText(item["icbSectorDescription"])
			}
			holdings = append(holdings, composition.Holding{
				Name:       name,
				Weight:     weight / 100,
				Ticker:     issuerhttp.UText(item["ticker"]),
				Country:    issuerhttp.UText(item["bloombergIsoCountry"]),
				Sector:     sector,
				AssetClass: issuerhttp.UText(item["securityType"]),
			})
		}
		key = block["lastItemKey"]
		if key == nil || issuerhttp.Text(key) == "" {
			key = nil
			break
		}
	}
	if len(holdings) == 0 {
		return nil, composition.ParseError(name, "no holdings parsed from GraphQL")
	}
	if asOf == "" {
		return nil, composition.ParseError(name, "holdings have no usable effectiveDate")
	}
	_ = currency
	return &composition.Fragment{
		Source:       name,
		SourceURL:    graphqlURL,
		AsOfDate:     asOf,
		FundName:     fundName,
		Holdings:     holdings,
		FullHoldings: true,
	}, nil
}

func graphqlData(body []byte, operation string) (map[string]any, error) {
	decoded, err := issuerhttp.DecodeJSON(body)
	if err != nil {
		return nil, composition.ParseError(name, "decode GraphQL JSON: "+err.Error())
	}
	top := issuerhttp.Map(decoded)
	if top == nil {
		return nil, composition.ParseError(name, "GraphQL answer is not an object")
	}
	if errs, ok := top["errors"].([]any); ok && len(errs) > 0 {
		return nil, composition.Unavailable(name, fmt.Sprintf("GraphQL %s answered with errors", operation))
	}
	data := issuerhttp.Map(top["data"])
	if data == nil {
		return nil, composition.Unavailable(name, fmt.Sprintf("GraphQL %s returned no data", operation))
	}
	return data, nil
}

func decodeAny(body []byte) (any, error) {
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.UseNumber()
	var v any
	if err := dec.Decode(&v); err != nil {
		return nil, err
	}
	return v, nil
}
