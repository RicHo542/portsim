package etf

import (
	"context"
	"os"
	"testing"
	"time"
)

// TestJustETFCompat checks the live justETF profile pages against the parser
// and validator. It is opt-in because it needs network access:
//
//	JUSTETF_LIVE=1 go test ./internal/etf -run TestJustETFCompat -v
func TestJustETFCompat(t *testing.T) {
	if os.Getenv("JUSTETF_LIVE") == "" {
		t.Skip("set JUSTETF_LIVE=1 to run the live justETF compatibility test")
	}
	client := NewClient()
	for _, isin := range seededISINs {
		t.Run(isin, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
			defer cancel()
			snapshot, err := client.Fetch(ctx, isin)
			if err != nil {
				t.Fatalf("justETF page structure changed or unreachable for %s: %v", isin, err)
			}
			if snapshot.AsOfDate == "" || len(snapshot.Holdings) == 0 || len(snapshot.Exposures) == 0 {
				t.Fatalf("justETF page for %s parsed into an incomplete snapshot: %+v", isin, snapshot)
			}
		})
	}
}
