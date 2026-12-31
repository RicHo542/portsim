// Package spdr fetches State Street SPDR UCITS ETF holdings from the fund
// finder (to map ISIN to ticker) and the daily EMEA holdings XLSX.
package spdr

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/xuri/excelize/v2"

	"portsim/api/internal/composition"
	"portsim/api/internal/composition/providers/internal/issuerhttp"
)

const (
	name        = "spdr"
	finderURL   = "https://www.ssga.com/bin/v1/ssmp/fund/fundfinder"
	holdingsURL = "https://www.ssga.com/library-content/products/fund-data/etfs/emea/holdings-daily-emea-en-%s.xlsx"
	indexTTL    = 24 * time.Hour
)

var kidISIN = regexp.MustCompile(`isin=([A-Z]{2}[A-Z0-9]{9}[0-9])`)

type Provider struct {
	client *http.Client
	now    func() time.Time

	mu     sync.Mutex
	funds  map[string]finderEntry // keyed by ISIN
	fundAt time.Time
}

type finderEntry struct {
	Name   string
	Ticker string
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
		return nil, composition.NotListed(name, "not in the SPDR fund list")
	}
	slug := strings.ReplaceAll(strings.TrimSuffix(strings.TrimSpace(entry.Ticker), "^"), " ", "-")
	slug = strings.ToLower(slug)
	url := fmt.Sprintf(holdingsURL, slug)
	body, status, err := issuerhttp.Get(ctx, p.client, url, nil, nil)
	if err != nil {
		return nil, composition.Unavailable(name, err.Error())
	}
	if status != http.StatusOK {
		return nil, composition.Unavailable(name, issuerhttp.DescribeStatus(status, body))
	}
	meta, holdings, err := parseHoldings(body)
	if err != nil {
		return nil, composition.ParseError(name, err.Error())
	}
	asOf, err := parseDate(meta["Holdings As Of:"])
	if err != nil {
		return nil, composition.ParseError(name, err.Error())
	}
	return &composition.Fragment{
		Source:       name,
		SourceURL:    url,
		AsOfDate:     asOf,
		FundName:     firstNonEmpty(meta["Fund Name:"], entry.Name),
		Holdings:     holdings,
		FullHoldings: true,
	}, nil
}

func (p *Provider) lookup(ctx context.Context, isin string) (*finderEntry, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.funds == nil || p.now().Sub(p.fundAt) > indexTTL {
		funds, err := p.fetchFinder(ctx)
		if err != nil {
			if p.funds != nil {
				if e, ok := p.funds[isin]; ok {
					return &e, nil
				}
				return nil, err
			}
			return nil, err
		}
		p.funds = funds
		p.fundAt = p.now()
	}
	if e, ok := p.funds[isin]; ok {
		return &e, nil
	}
	return nil, nil
}

func (p *Provider) fetchFinder(ctx context.Context) (map[string]finderEntry, error) {
	params := url.Values{}
	params.Set("country", "de")
	params.Set("language", "de")
	params.Set("role", "individual")
	params.Set("product", "etfs")
	params.Set("ui", "fund-finder")
	body, status, err := issuerhttp.Get(ctx, p.client, finderURL, params, nil)
	if err != nil {
		return nil, composition.Unavailable(name, err.Error())
	}
	if status != http.StatusOK {
		return nil, composition.Unavailable(name, issuerhttp.DescribeStatus(status, body))
	}
	return parseFinder(body)
}

func parseFinder(body []byte) (map[string]finderEntry, error) {
	decoded, err := issuerhttp.DecodeJSON(body)
	if err != nil {
		return nil, composition.ParseError(name, "decode fund finder: "+err.Error())
	}
	node := decoded
	for _, key := range []string{"data", "funds", "etfs", "datas"} {
		node = issuerhttp.Map(node)[key]
	}
	funds, ok := node.([]any)
	if !ok {
		return nil, composition.Unavailable(name, "fund list path missing in the answer")
	}
	out := map[string]finderEntry{}
	for _, fundVal := range funds {
		fund := issuerhttp.Map(fundVal)
		if fund == nil {
			continue
		}
		ticker := issuerhttp.Text(fund["fundTicker"])
		if ticker == "" {
			continue
		}
		fundName := issuerhttp.Text(fund["fundName"])
		for _, groupVal := range issuerhttp.List(fund["documentPdf"]) {
			for _, docVal := range issuerhttp.List(issuerhttp.Map(groupVal)["docs"]) {
				path := issuerhttp.UText(issuerhttp.Map(docVal)["path"])
				m := kidISIN.FindStringSubmatch(path)
				if len(m) == 2 {
					if _, exists := out[m[1]]; !exists {
						out[m[1]] = finderEntry{Name: fundName, Ticker: ticker}
					}
				}
			}
		}
	}
	if len(out) == 0 {
		return nil, composition.ParseError(name, "fund finder contained no funds with ISIN links")
	}
	return out, nil
}

var monthNumbers = map[string]string{
	"jan": "01", "feb": "02", "mar": "03", "apr": "04", "may": "05", "jun": "06",
	"jul": "07", "aug": "08", "sep": "09", "oct": "10", "nov": "11", "dec": "12",
}

func parseDate(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	parts := strings.Split(raw, "-")
	if len(parts) != 3 {
		return "", fmt.Errorf("invalid holdings date %q", raw)
	}
	month, ok := monthNumbers[strings.ToLower(parts[1])]
	if !ok {
		return "", fmt.Errorf("invalid holdings date %q", raw)
	}
	day, err := strconv.Atoi(parts[0])
	if err != nil || day < 1 || day > 31 {
		return "", fmt.Errorf("invalid holdings date %q", raw)
	}
	year, err := strconv.Atoi(parts[2])
	if err != nil {
		return "", fmt.Errorf("invalid holdings date %q", raw)
	}
	return fmt.Sprintf("%04d-%s-%02d", year, month, day), nil
}

func parseHoldings(body []byte) (map[string]string, []composition.Holding, error) {
	f, err := excelize.OpenReader(bytes.NewReader(body))
	if err != nil {
		return nil, nil, fmt.Errorf("open XLSX: %w", err)
	}
	defer f.Close()
	sheets := f.GetSheetList()
	if len(sheets) == 0 {
		return nil, nil, fmt.Errorf("XLSX has no sheets")
	}
	rows, err := f.GetRows(sheets[0], excelize.Options{RawCellValue: true})
	if err != nil {
		return nil, nil, fmt.Errorf("read sheet: %w", err)
	}
	meta := map[string]string{}
	headerAt := -1
	var header []string
	for i, row := range rows {
		clean := cleanRow(row)
		if headerContains(clean, "Percent of Fund") {
			headerAt = i
			header = clean
			break
		}
		if len(clean) > 1 && strings.HasSuffix(clean[0], ":") {
			meta[clean[0]] = clean[1]
		}
	}
	if headerAt < 0 {
		return nil, nil, fmt.Errorf("header row with 'Percent of Fund' not found")
	}
	idx := map[string]int{}
	for i, label := range header {
		idx[label] = i
	}
	for _, label := range []string{"ISIN", "Security Name", "Percent of Fund"} {
		if _, ok := idx[label]; !ok {
			return nil, nil, fmt.Errorf("expected column %q missing", label)
		}
	}
	cell := func(row []string, label string) string {
		at, ok := idx[label]
		if !ok || at >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[at])
	}
	holdings := make([]composition.Holding, 0, len(rows)-headerAt-1)
	for _, row := range rows[headerAt+1:] {
		row = cleanRow(row)
		weightAt, ok := idx["Percent of Fund"]
		if !ok || weightAt >= len(row) {
			break
		}
		pct, err := strconv.ParseFloat(strings.ReplaceAll(strings.TrimSpace(row[weightAt]), ",", "."), 64)
		if err != nil {
			break
		}
		if pct <= 0 {
			continue
		}
		name := composition.CleanText(cell(row, "Security Name"))
		if name == "" {
			continue
		}
		holdings = append(holdings, composition.Holding{
			Name:       name,
			Weight:     pct / 100,
			ISIN:       cell(row, "ISIN"),
			Country:    cell(row, "Trade Country Name"),
			Sector:     cell(row, "Sector Classification"),
			Currency:   cell(row, "Currency"),
			AssetClass: cell(row, "Asset Class"),
		})
	}
	if len(holdings) == 0 {
		return nil, nil, fmt.Errorf("no holdings parsed from XLSX")
	}
	return meta, holdings, nil
}

func cleanRow(row []string) []string {
	out := make([]string, len(row))
	for i, cell := range row {
		out[i] = strings.TrimSpace(cell)
	}
	return out
}

func headerContains(row []string, label string) bool {
	for _, cell := range row {
		if cell == label {
			return true
		}
	}
	return false
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}
