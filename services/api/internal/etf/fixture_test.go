package etf

import (
	"compress/gzip"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// seededISINs are the four demo ETFs seeded by the API. Their saved profile
// pages live in testdata as gzipped HTML captured from justETF.
var seededISINs = []string{
	"IE00B4L5Y983", // EUNL.DE iShares Core MSCI World
	"IE00BK5BQT80", // VWCE.DE Vanguard FTSE All-World
	"IE00BKM4GZ66", // IS3N.DE iShares Core MSCI EM IMI
	"DE0002635307", // EXSA.DE iShares STOXX Europe 600
}

func loadFixture(t *testing.T, isin string) string {
	t.Helper()
	path := filepath.Join("testdata", isin+".html.gz")
	f, err := os.Open(path)
	if err != nil {
		t.Fatalf("open fixture %s: %v", path, err)
	}
	defer f.Close()
	zr, err := gzip.NewReader(f)
	if err != nil {
		t.Fatalf("read fixture %s: %v", path, err)
	}
	defer zr.Close()
	body, err := io.ReadAll(zr)
	if err != nil {
		t.Fatalf("read fixture %s: %v", path, err)
	}
	return string(body)
}

func fixtureSourceURL(isin string) string {
	return "https://www.justetf.com/en/etf-profile.html?isin=" + isin
}

func TestParseSnapshotFixtures(t *testing.T) {
	for _, isin := range seededISINs {
		t.Run(isin, func(t *testing.T) {
			page := loadFixture(t, isin)
			snapshot, err := parseSnapshot(page, isin, fixtureSourceURL(isin))
			if err != nil {
				t.Fatalf("parseSnapshot(%s): %v", isin, err)
			}
			if _, err := time.Parse("2006-01-02", snapshot.AsOfDate); err != nil {
				t.Fatalf("as-of date %q: %v", snapshot.AsOfDate, err)
			}
			if snapshot.Source != "justetf" || snapshot.SourceURL != fixtureSourceURL(isin) {
				t.Fatalf("unexpected source metadata: %q %q", snapshot.Source, snapshot.SourceURL)
			}
			if len(snapshot.Holdings) != 10 {
				t.Fatalf("holdings = %d, want 10", len(snapshot.Holdings))
			}
			if snapshot.HoldingsCoverage <= 0 || snapshot.HoldingsCoverage > 1 {
				t.Fatalf("holdings coverage = %v, want (0, 1]", snapshot.HoldingsCoverage)
			}
			for i, h := range snapshot.Holdings {
				if strings.TrimSpace(h.Name) == "" || h.ISIN == "" {
					t.Fatalf("holding %d incomplete: %+v", i, h)
				}
				if h.Rank != i+1 {
					t.Fatalf("holding %d rank = %d", i, h.Rank)
				}
			}
			countries, sectors := 0, 0
			countryTotal, sectorTotal := 0.0, 0.0
			for _, e := range snapshot.Exposures {
				switch e.Dimension {
				case "country":
					countries++
					countryTotal += e.Weight
				case "sector":
					sectors++
					sectorTotal += e.Weight
				default:
					t.Fatalf("unexpected dimension %q", e.Dimension)
				}
			}
			if countries == 0 || sectors == 0 {
				t.Fatalf("exposures incomplete: countries=%d sectors=%d", countries, sectors)
			}
			if countryTotal < minExposureTotal || countryTotal > maxExposureTotal {
				t.Fatalf("country total = %.4f", countryTotal)
			}
			if sectorTotal < minExposureTotal || sectorTotal > maxExposureTotal {
				t.Fatalf("sector total = %.4f", sectorTotal)
			}
		})
	}
}

func TestParseSnapshotRejectsDrift(t *testing.T) {
	page := loadFixture(t, "IE00B4L5Y983")
	cases := []struct {
		name string
		page string
		isin string
	}{
		{name: "challenge page", page: "<html><body>Attention Required</body></html>", isin: "IE00B4L5Y983"},
		{name: "missing reference date", page: strings.Replace(page, `data-testid="tl_etf-holdings_reference-date"`, `data-testid="removed"`, 1), isin: "IE00B4L5Y983"},
		{name: "future reference date", page: strings.Replace(page, "30/11/2026", "01/01/2099", 1), isin: "IE00B4L5Y983"},
		{name: "implausibly old reference date", page: strings.Replace(page, "30/11/2026", "30/11/1995", 1), isin: "IE00B4L5Y983"},
		{name: "country weights do not sum to 100", page: strings.Replace(page, ">70.69%<", ">7.00%<", 1), isin: "IE00B4L5Y983"},
		{name: "skipped holdings row", page: strings.Replace(page, ">5.97%<", ">n/a<", 1), isin: "IE00B4L5Y983"},
		{name: "duplicate country label", page: strings.Replace(page, ">Japan<", ">United States<", 1), isin: "IE00B4L5Y983"},
		{name: "malformed ISIN", page: page, isin: "NOT-AN-ISIN"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if snapshot, err := parseSnapshot(tc.page, tc.isin, fixtureSourceURL(tc.isin)); err == nil {
				t.Fatalf("expected validation error, got snapshot %+v", snapshot)
			}
		})
	}
	t.Run("source URL does not contain ISIN", func(t *testing.T) {
		if _, err := parseSnapshot(page, "IE00B4L5Y983", "https://www.justetf.com/en/etf-profile.html"); err == nil {
			t.Fatal("expected validation error for mismatched source URL")
		}
	})
}
