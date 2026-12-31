// Package xtrackers fetches DWS/Xtrackers constituents from the issuer's
// public XLSX export, addressed directly by ISIN.
package xtrackers

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/xuri/excelize/v2"

	"portsim/api/internal/composition"
	"portsim/api/internal/composition/providers/internal/issuerhttp"
)

const (
	name = "xtrackers"
	urlF = "https://etf.dws.com/etfdata/export/GBR/ENG/excel/product/constituent/%s/"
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
	url := fmt.Sprintf(urlF, isin)
	body, status, err := issuerhttp.Get(ctx, p.client, url, nil, nil)
	if err != nil {
		return nil, composition.Unavailable(name, err.Error())
	}
	if status != http.StatusOK || len(body) < 2 || body[0] != 'P' || body[1] != 'K' {
		// Unknown ISINs answer with an HTML error page rather than an XLSX file.
		return nil, composition.NotListed(name, fmt.Sprintf("no constituents XLSX (HTTP %d)", status))
	}
	holdings, asOf, err := parseConstituents(body)
	if err != nil {
		return nil, composition.ParseError(name, err.Error())
	}
	return &composition.Fragment{
		Source:       name,
		SourceURL:    url,
		AsOfDate:     asOf,
		Holdings:     holdings,
		FullHoldings: true,
	}, nil
}

func parseConstituents(body []byte) ([]composition.Holding, string, error) {
	f, err := excelize.OpenReader(bytes.NewReader(body))
	if err != nil {
		return nil, "", fmt.Errorf("open XLSX: %w", err)
	}
	defer f.Close()
	sheets := f.GetSheetList()
	if len(sheets) == 0 {
		return nil, "", fmt.Errorf("XLSX has no sheets")
	}
	sheet := sheets[0]
	asOf := parseSheetDate(sheet)
	rows, err := f.GetRows(sheet, excelize.Options{RawCellValue: true})
	if err != nil {
		return nil, "", fmt.Errorf("read sheet: %w", err)
	}
	headerAt := -1
	header := []string(nil)
	for i, row := range rows {
		clean := cleanRow(row)
		if contains(clean, "Name") && contains(clean, "Weighting") {
			headerAt = i
			header = clean
			break
		}
	}
	if headerAt < 0 {
		return nil, "", fmt.Errorf("header row with 'Name' and 'Weighting' not found")
	}
	index := map[string]int{}
	for i, label := range header {
		index[label] = i
	}
	col := func(row []string, label string) string {
		at, ok := index[label]
		if !ok || at >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[at])
	}
	holdings := make([]composition.Holding, 0, len(rows)-headerAt)
	for _, row := range rows[headerAt+1:] {
		row = cleanRow(row)
		name := composition.CleanText(col(row, "Name"))
		if name == "" {
			continue
		}
		frac, err := strconv.ParseFloat(strings.ReplaceAll(col(row, "Weighting"), ",", "."), 64)
		if err != nil || frac <= 0 {
			continue
		}
		holdings = append(holdings, composition.Holding{
			Name:       name,
			ISIN:       col(row, "ISIN"),
			Country:    col(row, "Country"),
			Sector:     col(row, "Industry Classification"),
			Currency:   col(row, "Currency"),
			AssetClass: col(row, "Type of Security"),
			Weight:     frac,
		})
	}
	if len(holdings) == 0 {
		return nil, "", fmt.Errorf("no holdings parsed from XLSX")
	}
	if asOf == "" {
		return nil, "", fmt.Errorf("sheet name %q is not an as-of date", sheet)
	}
	return holdings, asOf, nil
}

func cleanRow(row []string) []string {
	out := make([]string, len(row))
	for i, cell := range row {
		out[i] = strings.TrimSpace(cell)
	}
	return out
}

func contains(row []string, label string) bool {
	for _, cell := range row {
		if cell == label {
			return true
		}
	}
	return false
}

func parseSheetDate(sheet string) string {
	s := strings.TrimSpace(sheet)
	if _, err := time.Parse("2006-01-02", s); err != nil {
		return ""
	}
	return s
}
