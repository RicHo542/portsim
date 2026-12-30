package etf

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"portsim/api/internal/model"
)

type Client struct {
	http *http.Client
}

type Listing struct {
	Code     string `json:"code"`
	Exchange string `json:"exchange"`
	Currency string `json:"currency"`
	Ticker   string `json:"ticker"`
	Reuters  string `json:"reuters"`
}

type Profile struct {
	ISIN     string    `json:"isin"`
	Name     string    `json:"name"`
	Ticker   string    `json:"ticker"`
	Listings []Listing `json:"listings"`
}

// SearchResult is one ETF row from the justETF ETF screener search. It lets
// Portsim resolve a ticker or fund name to an ISIN when none was supplied.
type SearchResult struct {
	ISIN   string `json:"isin"`
	Ticker string `json:"ticker"`
	Name   string `json:"name"`
	WKN    string `json:"wkn,omitempty"`
}

const browserUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"

func NewClient() *Client {
	return &Client{http: &http.Client{Timeout: 25 * time.Second}}
}

var (
	tagRe      = regexp.MustCompile(`(?s)<[^>]+>`)
	dateRe     = regexp.MustCompile(`\d{1,2}/\d{1,2}/\d{4}`)
	isinHrefRe = regexp.MustCompile(`stock-profiles/([A-Z0-9]{8,14})`)
	searchURL  = regexp.MustCompile(`"fetchCallbackUrl":"((?:\\.|[^"\\])*)"`)
	paramsURL  = regexp.MustCompile(`"etfsParams":"((?:\\.|[^"\\])*)"`)
)

func unquoteJSONString(raw string) string {
	var s string
	if err := json.Unmarshal([]byte(`"`+raw+`"`), &s); err == nil {
		return s
	}
	return raw
}

// parseSearchConfig extracts the AJAX callback URL and ETF filter parameters
// embedded in the server-rendered justETF search page.
func parseSearchConfig(page string) (callbackURL, etfsParams string) {
	if m := searchURL.FindStringSubmatch(page); len(m) > 1 {
		callbackURL = unquoteJSONString(m[1])
	}
	if m := paramsURL.FindStringSubmatch(page); len(m) > 1 {
		etfsParams = unquoteJSONString(m[1])
	}
	return callbackURL, etfsParams
}

func parseSearchResults(body []byte) ([]SearchResult, error) {
	var payload struct {
		Data []SearchResult `json:"data"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, fmt.Errorf("decode justETF search response: %w", err)
	}
	out := make([]SearchResult, 0, len(payload.Data))
	for _, r := range payload.Data {
		r.ISIN = strings.ToUpper(strings.TrimSpace(r.ISIN))
		r.Ticker = strings.ToUpper(strings.TrimSpace(r.Ticker))
		r.Name = strings.TrimSpace(r.Name)
		if r.ISIN == "" && r.Name == "" {
			continue
		}
		out = append(out, r)
	}
	return out, nil
}

// Search looks up ETFs on justETF by ticker, ISIN, WKN or fund name. The
// public search page loads its result table through a Wicket AJAX POST using a
// per-page callback URL and session cookies, so we mirror that exchange.
func (c *Client) Search(ctx context.Context, query string) ([]SearchResult, error) {
	query = strings.TrimSpace(query)
	if query == "" {
		return []SearchResult{}, nil
	}
	pageURL := "https://www.justetf.com/en/search.html?query=" + url.QueryEscape(query)
	jar, err := cookiejar.New(nil)
	if err != nil {
		return nil, err
	}
	client := &http.Client{Timeout: c.http.Timeout, Jar: jar}
	pageReq, err := http.NewRequestWithContext(ctx, http.MethodGet, pageURL, nil)
	if err != nil {
		return nil, err
	}
	pageReq.Header.Set("User-Agent", browserUserAgent)
	pageReq.Header.Set("Accept", "text/html,application/xhtml+xml")
	resp, err := client.Do(pageReq)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("justETF search status %d", resp.StatusCode)
	}
	page, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return nil, err
	}
	callbackURL, etfsParams := parseSearchConfig(string(page))
	if callbackURL == "" {
		return []SearchResult{}, nil
	}
	if etfsParams == "" {
		etfsParams = "query=" + query + "&ls=any&productGroup=epg-longOnly&productGroup=epg-activeEtfs&productGroup=epg-shortAndLeveraged&groupField=none"
	}
	if strings.HasPrefix(callbackURL, "/") {
		callbackURL = "https://www.justetf.com" + callbackURL
	}
	form := url.Values{
		"draw": {"1"}, "start": {"0"}, "length": {"10"},
		"search[value]": {""}, "search[regex]": {"false"},
		"ajaxsortOrder": {"desc"}, "ajaxsortField": {"fundSize"},
		"lang": {"en"}, "country": {"XE"}, "defaultCurrency": {"EUR"}, "universeType": {"private"},
		"etfsParams": {etfsParams},
	}
	postReq, err := http.NewRequestWithContext(ctx, http.MethodPost, callbackURL, strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	postReq.Header.Set("User-Agent", browserUserAgent)
	postReq.Header.Set("Accept", "application/json, text/javascript, */*; q=0.01")
	postReq.Header.Set("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8")
	postReq.Header.Set("X-Requested-With", "XMLHttpRequest")
	postReq.Header.Set("Referer", pageURL)
	postResp, err := client.Do(postReq)
	if err != nil {
		return nil, err
	}
	defer postResp.Body.Close()
	if postResp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("justETF search results status %d", postResp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(postResp.Body, 4<<20))
	if err != nil {
		return nil, err
	}
	return parseSearchResults(body)
}

func cleanText(s string) string {
	s = tagRe.ReplaceAllString(s, " ")
	s = html.UnescapeString(s)
	return strings.Join(strings.Fields(s), " ")
}

func parsePercent(s string) (float64, error) {
	s = strings.TrimSpace(cleanText(s))
	s = strings.TrimSuffix(s, "%")
	s = strings.ReplaceAll(s, ",", ".")
	v, err := strconv.ParseFloat(strings.TrimSpace(s), 64)
	if err != nil {
		return 0, err
	}
	return v / 100, nil
}

func findRows(html, dimension string) []string {
	re := regexp.MustCompile(`(?s)<tr[^>]*data-testid="etf-holdings_` + dimension + `_row"[^>]*>(.*?)</tr>`)
	matches := re.FindAllStringSubmatch(html, -1)
	out := make([]string, 0, len(matches))
	for _, m := range matches {
		out = append(out, m[1])
	}
	return out
}

func firstGroup(re *regexp.Regexp, s string) string {
	m := re.FindStringSubmatch(s)
	if len(m) > 1 {
		return m[1]
	}
	return ""
}

func exposureRows(html, dimension string) []model.ETFExposureValue {
	nameRe := regexp.MustCompile(`(?s)data-testid="tl_etf-holdings_` + dimension + `_value_name"[^>]*>(.*?)</`)
	pctRe := regexp.MustCompile(`(?s)data-testid="tl_etf-holdings_` + dimension + `_value_percentage"[^>]*>(.*?)</`)
	dim := "country"
	if dimension == "sectors" {
		dim = "sector"
	}
	out := make([]model.ETFExposureValue, 0)
	for _, row := range findRows(html, dimension) {
		label := cleanText(firstGroup(nameRe, row))
		if label == "" {
			continue
		}
		w, err := parsePercent(firstGroup(pctRe, row))
		if err != nil {
			continue
		}
		out = append(out, model.ETFExposureValue{Dimension: dim, Label: label, Weight: w})
	}
	return out
}

func holdingRows(html string) ([]model.ETFHolding, float64) {
	nameRe := regexp.MustCompile(`(?s)data-testid="tl_etf-holdings_top-holdings_link_name"[^>]*>(.*?)</`)
	pctRe := regexp.MustCompile(`(?s)data-testid="tl_etf-holdings_top-holdings_value_percentage"[^>]*>(.*?)</`)
	out := make([]model.ETFHolding, 0)
	total := 0.0
	for i, row := range findRows(html, "top-holdings") {
		name := cleanText(firstGroup(nameRe, row))
		if name == "" {
			continue
		}
		w, err := parsePercent(firstGroup(pctRe, row))
		if err != nil {
			continue
		}
		isin := ""
		if m := isinHrefRe.FindStringSubmatch(row); len(m) > 1 {
			isin = m[1]
		}
		out = append(out, model.ETFHolding{Name: name, ISIN: isin, Weight: w, Rank: i + 1})
		total += w
	}
	return out, total
}

// parseAsOf extracts the holdings reference date from the profile page. It
// deliberately does not substitute today's date when the marker is missing or
// unparseable: a missing date means the page did not render as expected.
func parseAsOf(page string) (string, bool) {
	re := regexp.MustCompile(`(?s)data-testid="tl_etf-holdings_reference-date"[^>]*>(.*?)</`)
	text := cleanText(firstGroup(re, page))
	if m := dateRe.FindString(text); m != "" {
		if t, err := time.Parse("02/01/2006", m); err == nil {
			return t.Format("2006-01-02"), true
		}
	}
	return "", false
}

func (c *Client) fetchPage(ctx context.Context, isin string) (string, string, error) {
	isin = strings.ToUpper(strings.TrimSpace(isin))
	if isin == "" {
		return "", "", errors.New("missing ISIN")
	}
	sourceURL := "https://www.justetf.com/en/etf-profile.html?isin=" + isin
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, sourceURL, nil)
	if err != nil {
		return "", "", err
	}
	req.Header.Set("User-Agent", browserUserAgent)
	req.Header.Set("Accept", "text/html,application/xhtml+xml")
	resp, err := c.http.Do(req)
	if err != nil {
		return "", "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", "", fmt.Errorf("justETF status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return "", "", err
	}
	return string(body), sourceURL, nil
}

// Profile returns the fund name and exchange listings/tickers from the public
// justETF profile. It is used to resolve an ISIN into a tradable Yahoo symbol.
func (c *Client) Profile(ctx context.Context, isin string) (*Profile, error) {
	isin = strings.ToUpper(strings.TrimSpace(isin))
	html, _, err := c.fetchPage(ctx, isin)
	if err != nil {
		return nil, err
	}
	p := parseProfile(html)
	p.ISIN = isin
	if p.Name == "" && len(p.Listings) == 0 {
		return nil, errors.New("justETF profile contained no fund data for this ISIN")
	}
	return p, nil
}

func parseProfile(html string) *Profile {
	p := &Profile{Listings: make([]Listing, 0)}
	nameRe := regexp.MustCompile(`(?s)data-testid="etf-profile-header_etf-name"[^>]*>(.*?)</`)
	p.Name = cleanText(firstGroup(nameRe, html))
	tickerRe := regexp.MustCompile(`(?s)data-testid="etf-profile-header_identifier-value-ticker"[^>]*>(.*?)</`)
	p.Ticker = cleanText(firstGroup(tickerRe, html))

	rowRe := regexp.MustCompile(`(?s)<tr[^>]*data-testid="etf-trade-data-panel_row-([a-z]+)"[^>]*>(.*?)</tr>`)
	for _, m := range rowRe.FindAllStringSubmatch(html, -1) {
		code, row := m[1], m[2]
		field := func(suffix string) string {
			re := regexp.MustCompile(`(?s)data-testid="etf-trade-data-panel_row-` + code + `_` + suffix + `"[^>]*>(.*?)</`)
			return cleanText(firstGroup(re, row))
		}
		reuters := field("reuters")
		if reuters == "" || reuters == "-" {
			continue
		}
		p.Listings = append(p.Listings, Listing{
			Code: code, Exchange: field("listing"), Currency: field("trade-currency"),
			Ticker: field("ticker"), Reuters: reuters,
		})
	}
	return p
}

// Fetch downloads and parses the public justETF profile for an ISIN. A page
// that does not parse into a complete, consistent snapshot is rejected so it
// can never overwrite the last good snapshot.
func (c *Client) Fetch(ctx context.Context, isin string) (*model.ETFSnapshot, error) {
	isin = strings.ToUpper(strings.TrimSpace(isin))
	page, sourceURL, err := c.fetchPage(ctx, isin)
	if err != nil {
		return nil, err
	}
	return parseSnapshot(page, isin, sourceURL)
}

// parseSnapshot turns a justETF profile page into a snapshot and validates it.
func parseSnapshot(page, isin, sourceURL string) (*model.ETFSnapshot, error) {
	countries := exposureRows(page, "countries")
	sectors := exposureRows(page, "sectors")
	holdings, holdingsCoverage := holdingRows(page)
	asOf, _ := parseAsOf(page)
	exposures := make([]model.ETFExposureValue, 0, len(countries)+len(sectors))
	exposures = append(exposures, countries...)
	exposures = append(exposures, sectors...)
	snapshot := &model.ETFSnapshot{
		AsOfDate:         asOf,
		Source:           "justetf",
		SourceURL:        sourceURL,
		HoldingsCoverage: holdingsCoverage,
		Holdings:         holdings,
		Exposures:        exposures,
	}
	if err := validateSnapshot(snapshot, isin, page); err != nil {
		return nil, err
	}
	return snapshot, nil
}
