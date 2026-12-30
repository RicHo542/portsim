package store

import (
	"context"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5"
	"portsim/api/internal/model"
)

// ---------- Prices ----------

func (s *Store) UpsertBars(ctx context.Context, instrumentID string, bars []model.Bar, source string) error {
	const chunkSize = 500
	for start := 0; start < len(bars); start += chunkSize {
		end := min(start+chunkSize, len(bars))
		batch := &pgx.Batch{}
		for _, b := range bars[start:end] {
			batch.Queue(`
				INSERT INTO price_bars (instrument_id, date, close, adj_close, volume, source, fetched_at)
				VALUES ($1::uuid, $2::date, $3, $4, $5, $6, now())
				ON CONFLICT (instrument_id, date) DO UPDATE SET
					close=EXCLUDED.close, adj_close=EXCLUDED.adj_close, volume=EXCLUDED.volume,
					source=EXCLUDED.source, fetched_at=now()`,
				instrumentID, b.Date, b.Close, b.AdjClose, b.Volume, source)
		}
		br := s.Pool.SendBatch(ctx, batch)
		for i := start; i < end; i++ {
			if _, err := br.Exec(); err != nil {
				_ = br.Close()
				return fmt.Errorf("upsert bar %d: %w", i, err)
			}
		}
		if err := br.Close(); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) GetBars(ctx context.Context, instrumentID string) ([]model.Bar, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT to_char(date, 'YYYY-MM-DD'), close, adj_close, volume
		FROM price_bars WHERE instrument_id::text=$1 ORDER BY date`, instrumentID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.Bar, 0)
	for rows.Next() {
		var b model.Bar
		if err := rows.Scan(&b.Date, &b.Close, &b.AdjClose, &b.Volume); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

func (s *Store) GetBarsRange(ctx context.Context, instrumentID, from, to string) ([]model.Bar, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT to_char(date, 'YYYY-MM-DD'), close, adj_close, volume
		FROM price_bars WHERE instrument_id::text=$1 AND ($2='' OR date >= $2::date) AND ($3='' OR date <= $3::date)
		ORDER BY date`, instrumentID, from, to)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.Bar, 0)
	for rows.Next() {
		var b model.Bar
		if err := rows.Scan(&b.Date, &b.Close, &b.AdjClose, &b.Volume); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

func (s *Store) LatestBar(ctx context.Context, instrumentID string) (*model.Bar, error) {
	var b model.Bar
	err := s.Pool.QueryRow(ctx, `
		SELECT to_char(date, 'YYYY-MM-DD'), close, adj_close, volume
		FROM price_bars WHERE instrument_id::text=$1 ORDER BY date DESC LIMIT 1`, instrumentID).
		Scan(&b.Date, &b.Close, &b.AdjClose, &b.Volume)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &b, nil
}

// ---------- FX ----------

func (s *Store) UpsertFXRates(ctx context.Context, base, quote string, rates []model.FXRate, source string) error {
	const chunkSize = 500
	for start := 0; start < len(rates); start += chunkSize {
		end := min(start+chunkSize, len(rates))
		batch := &pgx.Batch{}
		for _, r := range rates[start:end] {
			batch.Queue(`
				INSERT INTO fx_rates (base_currency, quote_currency, date, rate, source, fetched_at)
				VALUES ($1,$2,$3::date,$4,$5,now())
				ON CONFLICT (base_currency, quote_currency, date) DO UPDATE SET
					rate=EXCLUDED.rate, source=EXCLUDED.source, fetched_at=now()`,
				base, quote, r.Date, r.Rate, source)
		}
		br := s.Pool.SendBatch(ctx, batch)
		for i := start; i < end; i++ {
			if _, err := br.Exec(); err != nil {
				_ = br.Close()
				return fmt.Errorf("upsert fx %d: %w", i, err)
			}
		}
		if err := br.Close(); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) HasFX(ctx context.Context, base, quote string) (bool, error) {
	var n int
	err := s.Pool.QueryRow(ctx, `SELECT count(*) FROM fx_rates WHERE base_currency=$1 AND quote_currency=$2`, base, quote).Scan(&n)
	return n > 0, err
}

func (s *Store) GetFXRates(ctx context.Context, base, quote string) ([]model.FXRate, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT to_char(date, 'YYYY-MM-DD'), rate FROM fx_rates
		WHERE base_currency=$1 AND quote_currency=$2 ORDER BY date`, base, quote)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.FXRate, 0)
	for rows.Next() {
		var r model.FXRate
		if err := rows.Scan(&r.Date, &r.Rate); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}
