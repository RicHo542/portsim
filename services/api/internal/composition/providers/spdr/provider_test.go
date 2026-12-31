package spdr

import (
	"testing"

	"github.com/xuri/excelize/v2"
)

func TestParseFinderAndDate(t *testing.T) {
	body := []byte(`{"data":{"funds":{"etfs":{"datas":[
		{"fundName": "SPDR Test ETF", "fundTicker": "SPYW GY^", "documentPdf": [{"docs": [{"path": "/library-content/kids?isin=IE00B5M1WJ87&x=1"}]}]}
	]}}}}`)
	funds, err := parseFinder(body)
	if err != nil {
		t.Fatalf("parseFinder: %v", err)
	}
	e, ok := funds["IE00B5M1WJ87"]
	if !ok || e.Ticker != "SPYW GY^" || e.Name != "SPDR Test ETF" {
		t.Fatalf("unexpected finder entry: %+v", e)
	}
	date, err := parseDate("30-Oct-2026")
	if err != nil || date != "2026-10-30" {
		t.Fatalf("parseDate = %q, %v", date, err)
	}
}

func TestParseHoldings(t *testing.T) {
	f := excelize.NewFile()
	defer f.Close()
	sheet := "holdings"
	if err := f.SetSheetName("Sheet1", sheet); err != nil {
		t.Fatal(err)
	}
	rows := [][]any{
		{"Fund Name:", "SPDR Test ETF"},
		{"ISIN:", "IE00B5M1WJ87"},
		{"Holdings As Of:", "30-Oct-2026"},
		{},
		{"ISIN", "SEDOL", "Security Name", "Currency", "Number of Shares", "Percent of Fund", "Trade Country Name", "Local Price", "Sector Classification", "Industry Classification", "Base Market Value"},
		{"US0378331005", "2046251", "APPLE", "USD", 100, 5.5, "United States", 200, "Information Technology", "Technology", 1000},
		{"", "", "", "", "", "", "", "", "", "", ""},
	}
	for r, row := range rows {
		for c, val := range row {
			if val == "" {
				continue
			}
			cell, _ := excelize.CoordinatesToCellName(c+1, r+1)
			if err := f.SetCellValue(sheet, cell, val); err != nil {
				t.Fatal(err)
			}
		}
	}
	buf, err := f.WriteToBuffer()
	if err != nil {
		t.Fatal(err)
	}
	meta, holdings, err := parseHoldings(buf.Bytes())
	if err != nil {
		t.Fatalf("parseHoldings: %v", err)
	}
	if meta["Holdings As Of:"] != "30-Oct-2026" || meta["Fund Name:"] != "SPDR Test ETF" {
		t.Fatalf("unexpected meta: %+v", meta)
	}
	if len(holdings) != 1 || holdings[0].Name != "APPLE" || holdings[0].Weight != 0.055 || holdings[0].Country != "United States" {
		t.Fatalf("unexpected holdings: %+v", holdings)
	}
}
