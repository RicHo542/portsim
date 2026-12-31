// Package ishares fetches full holdings from BlackRock's iShares product data
// API (the same data behind the "Download holdings" link on iShares pages).
package ishares

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"sync"
	"time"

	"portsim/api/internal/composition"
	"portsim/api/internal/composition/providers/internal/issuerhttp"
)

const (
	name        = "ishares"
	indexURL    = "https://www.ishares.com/varnish-api/blk-product-screener-server/api/v1/product-screener/product-data"
	holdingsURL = "https://www.ishares.com/varnish-api/uk-retail01-product-data/product-data/api/v2/get-product-data"
	indexTTL    = 24 * time.Hour
)

type indexEntry struct {
	PortfolioID string
	FundName    string
	Currency    string
}

type Provider struct {
	client *http.Client
	now    func() time.Time

	mu      sync.Mutex
	index   map[string]indexEntry
	indexAt time.Time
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
	entry, err := p.lookup(ctx, isin)
	if err != nil {
		return nil, err
	}
	if entry == nil {
		return nil, composition.NotListed(name, "not in the iShares product index")
	}
	params := url.Values{}
	params.Set("appSubType", "ISHARES")
	params.Set("appType", "PRODUCT_PAGE")
	params.Set("component", "holdings")
	params.Set("locale", "en_GB")
	params.Set("portfolioId", entry.PortfolioID)
	params.Set("targetSite", "ishares-uk")
	params.Set("userType", "individual")
	params.Set("excludeContent", "true")
	params.Set("includeConfig", "false")
	body, status, err := issuerhttp.Get(ctx, p.client, holdingsURL, params, nil)
	if err != nil {
		return nil, composition.Unavailable(name, err.Error())
	}
	if status == http.StatusInternalServerError {
		// German-domiciled iShares funds (e.g. EXSA, EXS2) are not served by
		// the en_GB locale of this API; the de_DE locale returns their data.
		params.Set("locale", "de_DE")
		body, status, err = issuerhttp.Get(ctx, p.client, holdingsURL, params, nil)
		if err != nil {
			return nil, composition.Unavailable(name, err.Error())
		}
	}
	switch status {
	case http.StatusOK:
	case http.StatusForbidden:
		return nil, composition.Unavailable(name, "iShares refused the request (HTTP 403; most cloud/datacenter IPs are blocked)")
	default:
		return nil, composition.Unavailable(name, issuerhttp.DescribeStatus(status, body))
	}
	holdings, asOf, err := parseHoldings(body)
	if err != nil {
		return nil, composition.ParseError(name, err.Error())
	}
	return &composition.Fragment{
		Source:       name,
		SourceURL:    holdingsURL + "?" + params.Encode(),
		AsOfDate:     asOf,
		FundName:     entry.FundName,
		Holdings:     holdings,
		FullHoldings: true,
	}, nil
}

func (p *Provider) lookup(ctx context.Context, isin string) (*indexEntry, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.index == nil || p.now().Sub(p.indexAt) > indexTTL {
		idx, err := p.fetchIndex(ctx)
		if err != nil {
			if p.index != nil {
				// Keep serving the last good index if iShares is temporarily unreachable.
				if e, ok := p.index[isin]; ok {
					return &e, nil
				}
				return nil, err
			}
			return nil, err
		}
		p.index = idx
		p.indexAt = p.now()
	}
	if e, ok := p.index[isin]; ok {
		return &e, nil
	}
	return nil, nil
}

func (p *Provider) fetchIndex(ctx context.Context) (map[string]indexEntry, error) {
	params := url.Values{}
	params.Set("country", "de")
	params.Set("language", "de")
	params.Set("siteName", "de-ishares-v2")
	params.Set("userType", "individual")
	body, status, err := issuerhttp.Get(ctx, p.client, indexURL, params, nil)
	if err != nil {
		return nil, composition.Unavailable(name, err.Error())
	}
	if status == http.StatusForbidden {
		return nil, composition.Unavailable(name, "iShares refused the product index (HTTP 403; most cloud/datacenter IPs are blocked)")
	}
	if status != http.StatusOK {
		return nil, composition.Unavailable(name, issuerhttp.DescribeStatus(status, body))
	}
	idx, err := parseIndex(body)
	if err != nil {
		return nil, composition.ParseError(name, "product index: "+err.Error())
	}
	return idx, nil
}

func atoiOrEmpty(s string) string {
	for _, r := range s {
		if r < '0' || r > '9' {
			return ""
		}
	}
	return s
}

func assertPortfolioID(v string) (string, error) {
	id := atoiOrEmpty(v)
	if id == "" {
		return "", fmt.Errorf("portfolioId missing for the fund")
	}
	return id, nil
}
