package store

import (
	"context"
	"portsim/api/internal/model"
	"time"
)

// ---------- Data status ----------

type DataStat struct {
	Instrument       model.Instrument
	BarCount         int
	FirstDate        string
	LastDate         string
	LastFetched      *time.Time
	SnapshotDate     string
	SnapshotSource   string
	SnapshotCoverage float64
	SnapshotComplete bool
	SnapshotFetched  *time.Time
}

func (s *Store) DataStatus(ctx context.Context) ([]DataStat, error) {
	instruments, err := s.ListInstruments(ctx, "", true)
	if err != nil {
		return nil, err
	}
	out := make([]DataStat, 0, len(instruments))
	for _, in := range instruments {
		st := DataStat{Instrument: in}
		_ = s.Pool.QueryRow(ctx, `
			SELECT count(*), COALESCE(to_char(min(date),'YYYY-MM-DD'),''), COALESCE(to_char(max(date),'YYYY-MM-DD'),''), max(fetched_at)
			FROM price_bars WHERE instrument_id::text=$1`, in.ID).Scan(&st.BarCount, &st.FirstDate, &st.LastDate, &st.LastFetched)
		if in.Kind == "etf" {
			_ = s.Pool.QueryRow(ctx, `
				SELECT COALESCE(to_char(as_of_date,'YYYY-MM-DD'),''), source, holdings_coverage, holdings_complete, fetched_at
				FROM etf_snapshots WHERE instrument_id::text=$1 ORDER BY fetched_at DESC LIMIT 1`, in.ID).
				Scan(&st.SnapshotDate, &st.SnapshotSource, &st.SnapshotCoverage, &st.SnapshotComplete, &st.SnapshotFetched)
		}
		out = append(out, st)
	}
	return out, nil
}
