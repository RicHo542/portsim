package etf

import (
	"math"
	"strings"
	"testing"
)

const fixtureHTML = `
<div data-testid="tl_etf-holdings_reference-date">As of 30/10/2026</div>
<table data-testid="etf-holdings_top-holdings_table">
<tr data-testid="etf-holdings_top-holdings_row">
  <td><a data-testid="tl_etf-holdings_top-holdings_link_name" href="/en/stock-profiles/US0378331005" title="Apple"><span>Apple</span></a></td>
  <td><span data-testid="tl_etf-holdings_top-holdings_value_percentage">5.62%</span></td>
</tr>
<tr data-testid="etf-holdings_top-holdings_row">
  <td><a data-testid="tl_etf-holdings_top-holdings_link_name" href="/en/stock-profiles/US67066G1040" title="NVIDIA Corp."><span>NVIDIA Corp.</span></a></td>
  <td><span data-testid="tl_etf-holdings_top-holdings_value_percentage">5.23%</span></td>
</tr>
</table>
<table data-testid="etf-holdings_countries_table">
<tr data-testid="etf-holdings_countries_row">
  <td data-testid="tl_etf-holdings_countries_value_name">United States</td>
  <td><span data-testid="tl_etf-holdings_countries_value_percentage">70.50%</span></td>
</tr>
<tr data-testid="etf-holdings_countries_row">
  <td data-testid="tl_etf-holdings_countries_value_name">Other</td>
  <td><span data-testid="tl_etf-holdings_countries_value_percentage">16.68%</span></td>
</tr>
</table>
<table data-testid="etf-holdings_sectors_table">
<tr data-testid="etf-holdings_sectors_row">
  <td data-testid="tl_etf-holdings_sectors_value_name">Technology</td>
  <td><span data-testid="tl_etf-holdings_sectors_value_percentage">25.10%</span></td>
</tr>
<tr data-testid="etf-holdings_sectors_row">
  <td data-testid="tl_etf-holdings_sectors_value_name">Other</td>
  <td><span data-testid="tl_etf-holdings_sectors_value_percentage">18.40%</span></td>
</tr>
</table>`

const fixtureProfileHTML = `
<h1 data-testid="etf-profile-header_etf-name">Test World UCITS ETF (Acc)</h1>
<span data-testid="etf-profile-header_identifier-value-ticker">VWCE</span>
<table>
<tr data-testid="etf-trade-data-panel_row-xams">
  <td data-testid="etf-trade-data-panel_row-xams_listing">Euronext Amsterdam</td>
  <td data-testid="etf-trade-data-panel_row-xams_trade-currency">EUR</td>
  <td data-testid="etf-trade-data-panel_row-xams_ticker">VWCE</td>
  <td data-testid="etf-trade-data-panel_row-xams_reuters">VWCE.AS</td>
</tr>
<tr data-testid="etf-trade-data-panel_row-xetr">
  <td data-testid="etf-trade-data-panel_row-xetr_listing">XETRA</td>
  <td data-testid="etf-trade-data-panel_row-xetr_trade-currency">EUR</td>
  <td data-testid="etf-trade-data-panel_row-xetr_ticker">VWCE</td>
  <td data-testid="etf-trade-data-panel_row-xetr_reuters">VWCE.DE</td>
</tr>
<tr data-testid="etf-trade-data-panel_row-xstu">
  <td data-testid="etf-trade-data-panel_row-xstu_listing">Stuttgart Stock Exchange</td>
  <td data-testid="etf-trade-data-panel_row-xstu_trade-currency">EUR</td>
  <td data-testid="etf-trade-data-panel_row-xstu_ticker">VWCE</td>
  <td data-testid="etf-trade-data-panel_row-xstu_reuters">-</td>
</tr>
<tr data-testid="etf-trade-data-panel_row-xlon">
  <td data-testid="etf-trade-data-panel_row-xlon_listing">London Stock Exchange</td>
  <td data-testid="etf-trade-data-panel_row-xlon_trade-currency">USD</td>
  <td data-testid="etf-trade-data-panel_row-xlon_ticker">VWRA</td>
  <td data-testid="etf-trade-data-panel_row-xlon_reuters">VWRA.L</td>
</tr>
</table>`

func TestParseProfileFixture(t *testing.T) {
	p := parseProfile(fixtureProfileHTML)
	if p.Name != "Test World UCITS ETF (Acc)" {
		t.Fatalf("profile name = %q", p.Name)
	}
	if p.Ticker != "VWCE" {
		t.Fatalf("profile ticker = %q", p.Ticker)
	}
	if len(p.Listings) != 3 {
		t.Fatalf("listings = %d, want 3 (rows without Reuters symbols are skipped): %+v", len(p.Listings), p.Listings)
	}
	if p.Listings[0].Code != "xams" || p.Listings[0].Reuters != "VWCE.AS" || p.Listings[0].Currency != "EUR" {
		t.Fatalf("unexpected first listing: %+v", p.Listings[0])
	}
	if p.Listings[1].Code != "xetr" || p.Listings[1].Exchange != "XETRA" || p.Listings[1].Reuters != "VWCE.DE" {
		t.Fatalf("unexpected XETRA listing: %+v", p.Listings[1])
	}
	if p.Listings[2].Code != "xlon" || p.Listings[2].Reuters != "VWRA.L" {
		t.Fatalf("unexpected LSE listing: %+v", p.Listings[2])
	}
}

func TestParseSearchConfigAndResults(t *testing.T) {
	page := `<script>etfsTablePanelInit('etfsTablePanel', {"fetchCallbackUrl":"/en/search.html?0-1.0-table&query=EXS2\u0026_wicket=1","etfsParams":"query=EXS2\u0026ls=any"});</script>`
	callback, params := parseSearchConfig(page)
	if callback != "/en/search.html?0-1.0-table&query=EXS2&_wicket=1" {
		t.Fatalf("callback = %q", callback)
	}
	if params != "query=EXS2&ls=any" {
		t.Fatalf("params = %q", params)
	}
	if callback, _ := parseSearchConfig(`<html>no results</html>`); callback != "" {
		t.Fatalf("expected empty callback for a page without results, got %q", callback)
	}

	body := []byte(`{"recordsTotal":1,"data":[{"isin":"de0005933972","ticker":" exs2 ","name":"iShares TecDAX UCITS ETF (DE)","wkn":"593397"}]}`)
	rows, err := parseSearchResults(body)
	if err != nil {
		t.Fatalf("parseSearchResults: %v", err)
	}
	if len(rows) != 1 || rows[0].ISIN != "DE0005933972" || rows[0].Ticker != "EXS2" || rows[0].Name != "iShares TecDAX UCITS ETF (DE)" {
		t.Fatalf("unexpected rows: %+v", rows)
	}
	if _, err := parseSearchResults([]byte("not json")); err == nil || !strings.Contains(err.Error(), "decode justETF search") {
		t.Fatalf("expected decode error, got %v", err)
	}
}

func closeTo(t *testing.T, name string, got, want float64) {
	t.Helper()
	if math.Abs(got-want) > 1e-9 {
		t.Fatalf("%s = %v, want %v", name, got, want)
	}
}

func TestParseCompositionFixture(t *testing.T) {
	countries := exposureRows(fixtureHTML, "countries")
	if len(countries) != 2 {
		t.Fatalf("countries = %d, want 2", len(countries))
	}
	if countries[0].Dimension != "country" || countries[0].Label != "United States" {
		t.Fatalf("unexpected first country: %+v", countries[0])
	}
	closeTo(t, "US weight", countries[0].Weight, 0.705)
	if countries[1].Label != "Other" {
		t.Fatalf("residual country label = %q", countries[1].Label)
	}

	sectors := exposureRows(fixtureHTML, "sectors")
	if len(sectors) != 2 || sectors[0].Dimension != "sector" || sectors[0].Label != "Technology" {
		t.Fatalf("unexpected sectors: %+v", sectors)
	}
	closeTo(t, "Technology weight", sectors[0].Weight, 0.251)

	holdings, coverage := holdingRows(fixtureHTML)
	if len(holdings) != 2 {
		t.Fatalf("holdings = %d, want 2", len(holdings))
	}
	if holdings[0].Name != "Apple" || holdings[0].ISIN != "US0378331005" || holdings[0].Rank != 1 {
		t.Fatalf("unexpected first holding: %+v", holdings[0])
	}
	if holdings[1].Name != "NVIDIA Corp." || holdings[1].ISIN != "US67066G1040" || holdings[1].Rank != 2 {
		t.Fatalf("unexpected second holding: %+v", holdings[1])
	}
	closeTo(t, "holdings coverage", coverage, 0.1085)

	got, ok := parseAsOf(fixtureHTML)
	if !ok || got != "2026-10-30" {
		t.Fatalf("as-of date = %q (ok=%v), want 2026-10-30", got, ok)
	}
}
