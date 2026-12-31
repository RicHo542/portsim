package stack

import (
	"context"
	"os"
	"testing"
	"time"

	"portsim/api/internal/composition"
	"portsim/api/internal/etf"
	"portsim/api/internal/model"
)

// TestLiveStack hits real issuer endpoints. Run with COMPOSITION_LIVE=1.
func TestLiveStack(t *testing.T) {
	if os.Getenv("COMPOSITION_LIVE") == "" {
		t.Skip("set COMPOSITION_LIVE=1 to hit live issuer endpoints")
	}
	queries := []struct {
		label, isin, symbol, wantSource string
	}{
		{"iShares", "IE00B4L5Y983", "EUNL.DE", "ishares"},
		{"Xtrackers", "IE00BGV5VN51", "XAIX.DE", "xtrackers"},
		{"Amundi", "IE000BI8OT95", "MWRE.DE", "amundi"},
		{"Vanguard", "IE00BK5BQT80", "VWCE.DE", "vanguard"},
		{"SPDR", "IE00B5M1WJ87", "SPDR-TEST", "spdr"},
		{"iShares DE (EXSA)", "DE0002635307", "EXSA.DE", "ishares"},
		{"iShares DE (EXS2)", "DE0005933972", "EXS2.DE", "ishares"},
	}
	r := New(etf.NewClient(), nil)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	for _, q := range queries {
		q := q
		t.Run(q.label, func(t *testing.T) {
			res, err := r.Resolve(ctx, composition.Request{Instrument: model.Instrument{ISIN: q.isin, Symbol: q.symbol}})
			if err != nil {
				t.Fatalf("Resolve: %v (attempts %+v)", err, res.Attempts)
			}
			t.Logf("source=%s satisfied=%v holdings=%d country=%.1f%% sector=%.1f%% company=%.1f%% asOf=%s",
				res.Snapshot.Source, res.Satisfied, len(res.Snapshot.Holdings),
				res.Assessment.CountryCoverage*100, res.Assessment.SectorCoverage*100, res.Assessment.CompanyCoverage*100, res.Snapshot.AsOfDate)
			for _, a := range res.Attempts {
				t.Logf("  %s: %s %s (%s)", a.Provider, a.Outcome, a.Detail, a.Duration)
			}
			if !res.Satisfied {
				t.Fatalf("expected full holdings, got partial from %s", res.Snapshot.Source)
			}
			if res.Snapshot.Source != q.wantSource {
				t.Fatalf("source = %q, want %q", res.Snapshot.Source, q.wantSource)
			}
		})
	}
}
