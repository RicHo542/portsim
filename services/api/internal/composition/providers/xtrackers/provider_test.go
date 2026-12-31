package xtrackers

import (
	"testing"

	"github.com/xuri/excelize/v2"
)

func TestParseConstituents(t *testing.T) {
	f := excelize.NewFile()
	defer f.Close()
	sheet := "2026-12-30"
	if err := f.SetSheetName("Sheet1", sheet); err != nil {
		t.Fatal(err)
	}
	rows := [][]any{
		{"Disclaimer text"},
		{"", "Name", "ISIN", "Country", "Currency", "Exchange", "Type of Security", "Rating", "Primary Listing", "Industry Classification", "Weighting"},
		{1, "APPLE", "US0378331005", "United States", "USD", "NASDAQ", "Equities", "", "", "Information Technology", 0.055},
		{2, "CASH", "", "", "USD", "", "Cash", "", "", "", 0.005},
	}
	for r, row := range rows {
		for c, val := range row {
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
	holdings, asOf, err := parseConstituents(buf.Bytes())
	if err != nil {
		t.Fatalf("parseConstituents: %v", err)
	}
	if asOf != "2026-12-30" {
		t.Fatalf("asOf = %q", asOf)
	}
	if len(holdings) != 2 || holdings[0].Name != "APPLE" || holdings[0].Weight != 0.055 || holdings[0].Sector != "Information Technology" {
		t.Fatalf("unexpected holdings: %+v", holdings)
	}
	if holdings[1].AssetClass != "Cash" {
		t.Fatalf("unexpected asset class: %+v", holdings[1])
	}
}
