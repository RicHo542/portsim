package market

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"portsim/api/internal/model"
)

type SearchResult struct {
	Symbol   string `json:"symbol"`
	Name     string `json:"name"`
	Kind     string `json:"kind"`
	Exchange string `json:"exchange,omitempty"`
	ISIN     string `json:"isin,omitempty"`
}

type ChartResult struct {
	Symbol    string
	Name      string
	Kind      string
	Exchange  string
	Currency  string
	Bars      []model.Bar
	Latest    *model.Bar
	FetchedAt time.Time
}

type Profile struct {
	Country string
	Sector  string
}

type Yahoo struct {
	client *http.Client
	mu     sync.Mutex
	crumb  string
}

func NewYahoo() *Yahoo {
	jar, _ := cookiejar.New(nil)
	return &Yahoo{
		client: &http.Client{
			Timeout: 25 * time.Second,
			Jar:     jar,
			CheckRedirect: func(req *http.Request, via []*http.Request) error {
				if len(via) >= 5 {
					return errors.New("too many redirects")
				}
				return nil
			},
		},
	}
}

func (y *Yahoo) get(ctx context.Context, rawURL string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36")
	req.Header.Set("Accept", "application/json,text/plain,*/*")
	resp, err := y.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 16<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("yahoo %s: status %d", req.URL.Path, resp.StatusCode)
	}
	return body, nil
}

func (y *Yahoo) Search(ctx context.Context, query string) ([]SearchResult, error) {
	q := strings.TrimSpace(query)
	if q == "" {
		return nil, nil
	}
	u := "https://query1.finance.yahoo.com/v1/finance/search?q=" + url.QueryEscape(q) + "&quotesCount=10&newsCount=0"
	body, err := y.get(ctx, u)
	if err != nil {
		return nil, err
	}
	var payload struct {
		Quotes []struct {
			Symbol    string `json:"symbol"`
			ShortName string `json:"shortname"`
			LongName  string `json:"longname"`
			QuoteType string `json:"quoteType"`
			Exchange  string `json:"exchange"`
			ExchDisp  string `json:"exchDisp"`
			ISIN      string `json:"isin"`
		} `json:"quotes"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, err
	}
	out := make([]SearchResult, 0, len(payload.Quotes))
	for _, q := range payload.Quotes {
		kind := ""
		switch strings.ToUpper(q.QuoteType) {
		case "ETF":
			kind = "etf"
		case "EQUITY":
			kind = "stock"
		case "MUTUALFUND":
			// European ETCs and similar exchange-traded products are typed as
			// mutual funds by Yahoo; Portsim treats them as generic "other".
			kind = "other"
		default:
			continue
		}
		name := q.LongName
		if name == "" {
			name = q.ShortName
		}
		if name == "" {
			name = q.Symbol
		}
		exch := q.Exchange
		if exch == "" {
			exch = q.ExchDisp
		}
		out = append(out, SearchResult{Symbol: q.Symbol, Name: name, Kind: kind, Exchange: exch, ISIN: q.ISIN})
	}
	return out, nil
}

func (y *Yahoo) Chart(ctx context.Context, symbol string, from, to time.Time) (*ChartResult, error) {
	sym := strings.TrimSpace(symbol)
	if sym == "" {
		return nil, errors.New("empty symbol")
	}
	q := url.Values{}
	q.Set("period1", strconv.FormatInt(from.Unix(), 10))
	q.Set("period2", strconv.FormatInt(to.Unix(), 10))
	q.Set("interval", "1d")
	q.Set("events", "div,split")
	u := "https://query1.finance.yahoo.com/v8/finance/chart/" + url.PathEscape(sym) + "?" + q.Encode()
	body, err := y.get(ctx, u)
	if err != nil {
		return nil, err
	}
	var payload struct {
		Chart struct {
			Result []struct {
				Meta struct {
					Currency           string  `json:"currency"`
					Symbol             string  `json:"symbol"`
					ExchangeName       string  `json:"exchangeName"`
					FullExchangeName   string  `json:"fullExchangeName"`
					InstrumentType     string  `json:"instrumentType"`
					LongName           string  `json:"longName"`
					ShortName          string  `json:"shortName"`
					RegularMarketPrice float64 `json:"regularMarketPrice"`
				} `json:"meta"`
				Timestamp  []int64 `json:"timestamp"`
				Indicators struct {
					Quote []struct {
						Close  []*float64 `json:"close"`
						Volume []*float64 `json:"volume"`
					} `json:"quote"`
					AdjClose []struct {
						AdjClose []*float64 `json:"adjclose"`
					} `json:"adjclose"`
				} `json:"indicators"`
			} `json:"result"`
			Error *struct {
				Code        string `json:"code"`
				Description string `json:"description"`
			} `json:"error"`
		} `json:"chart"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, fmt.Errorf("decode yahoo chart: %w", err)
	}
	if payload.Chart.Error != nil {
		return nil, fmt.Errorf("yahoo chart error: %s", payload.Chart.Error.Description)
	}
	if len(payload.Chart.Result) == 0 {
		return nil, errors.New("yahoo chart: no result")
	}
	r := payload.Chart.Result[0]
	if r.Meta.Currency == "" {
		return nil, errors.New("yahoo chart: missing currency")
	}
	if len(r.Indicators.Quote) == 0 || len(r.Indicators.Quote[0].Close) == 0 {
		return nil, errors.New("yahoo chart: no prices returned")
	}
	closes := r.Indicators.Quote[0].Close
	var volumes []*float64
	if len(r.Indicators.Quote[0].Volume) > 0 {
		volumes = r.Indicators.Quote[0].Volume
	}
	var adj []*float64
	if len(r.Indicators.AdjClose) > 0 {
		adj = r.Indicators.AdjClose[0].AdjClose
	}

	res := &ChartResult{Symbol: sym, Currency: strings.ToUpper(r.Meta.Currency), FetchedAt: time.Now().UTC()}
	res.Exchange = r.Meta.ExchangeName
	if res.Exchange == "" {
		res.Exchange = r.Meta.FullExchangeName
	}
	res.Name = r.Meta.LongName
	if res.Name == "" {
		res.Name = r.Meta.ShortName
	}
	if res.Name == "" {
		res.Name = sym
	}
	switch strings.ToUpper(r.Meta.InstrumentType) {
	case "ETF":
		res.Kind = "etf"
	case "EQUITY":
		res.Kind = "stock"
	case "MUTUALFUND":
		res.Kind = "other"
	}
	seen := make(map[string]struct{}, len(r.Timestamp))
	for i, ts := range r.Timestamp {
		if i >= len(closes) || closes[i] == nil {
			continue
		}
		date := time.Unix(ts, 0).UTC().Format("2006-01-02")
		if _, ok := seen[date]; ok {
			continue
		}
		closeVal := *closes[i]
		adjVal := closeVal
		if i < len(adj) && adj[i] != nil {
			adjVal = *adj[i]
		}
		if closeVal <= 0 || adjVal <= 0 {
			continue
		}
		vol := 0.0
		if i < len(volumes) && volumes[i] != nil {
			vol = *volumes[i]
		}
		seen[date] = struct{}{}
		res.Bars = append(res.Bars, model.Bar{Date: date, Close: closeVal, AdjClose: adjVal, Volume: vol})
	}
	if len(res.Bars) == 0 {
		return nil, errors.New("yahoo chart: no usable bars")
	}
	last := res.Bars[len(res.Bars)-1]
	res.Latest = &last
	return res, nil
}

func (y *Yahoo) ensureCrumb(ctx context.Context) (string, error) {
	y.mu.Lock()
	defer y.mu.Unlock()
	if y.crumb != "" {
		return y.crumb, nil
	}
	// The cookie endpoint commonly returns 404 while still setting the session cookie.
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://fc.yahoo.com", nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0")
	if resp, err := y.client.Do(req); err == nil {
		io.Copy(io.Discard, resp.Body)
		resp.Body.Close()
	}
	body, err := y.get(ctx, "https://query1.finance.yahoo.com/v1/test/getcrumb")
	if err != nil {
		return "", err
	}
	crumb := strings.TrimSpace(string(body))
	if crumb == "" || strings.Contains(crumb, "<") {
		return "", errors.New("yahoo: empty crumb")
	}
	y.crumb = crumb
	return crumb, nil
}

func (y *Yahoo) Profile(ctx context.Context, symbol string) (*Profile, error) {
	crumb, err := y.ensureCrumb(ctx)
	if err != nil {
		return nil, err
	}
	u := "https://query1.finance.yahoo.com/v10/finance/quoteSummary/" + url.PathEscape(symbol) +
		"?modules=assetProfile&crumb=" + url.QueryEscape(crumb)
	body, err := y.get(ctx, u)
	if err != nil {
		// Retry once with a fresh crumb.
		y.mu.Lock()
		y.crumb = ""
		y.mu.Unlock()
		crumb, err = y.ensureCrumb(ctx)
		if err != nil {
			return nil, err
		}
		u = "https://query1.finance.yahoo.com/v10/finance/quoteSummary/" + url.PathEscape(symbol) +
			"?modules=assetProfile&crumb=" + url.QueryEscape(crumb)
		body, err = y.get(ctx, u)
		if err != nil {
			return nil, err
		}
	}
	var payload struct {
		QuoteSummary struct {
			Result []struct {
				AssetProfile struct {
					Country string `json:"country"`
					Sector  string `json:"sector"`
				} `json:"assetProfile"`
			} `json:"result"`
		} `json:"quoteSummary"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, err
	}
	if len(payload.QuoteSummary.Result) == 0 {
		return nil, errors.New("yahoo profile: no result")
	}
	ap := payload.QuoteSummary.Result[0].AssetProfile
	return &Profile{Country: strings.TrimSpace(ap.Country), Sector: strings.TrimSpace(ap.Sector)}, nil
}
