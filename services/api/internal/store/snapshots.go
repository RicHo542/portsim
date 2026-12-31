package store

import (
	"context"
	"errors"
	"github.com/jackc/pgx/v5"
	"portsim/api/internal/model"
	"time"
)

// ---------- ETF snapshots ----------

func (s *Store) SaveSnapshot(ctx context.Context, snap model.ETFSnapshot) (string, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)

	var asOf any
	if snap.AsOfDate != "" {
		asOf = snap.AsOfDate
	}
	var id string
	err = tx.QueryRow(ctx, `
		INSERT INTO etf_snapshots (instrument_id, as_of_date, source, source_url, holdings_coverage, holdings_complete)
		VALUES ($1::uuid, $2::date, $3, $4, $5, $6) RETURNING id::text`,
		snap.InstrumentID, asOf, snap.Source, snap.SourceURL, snap.HoldingsCoverage, snap.HoldingsComplete).Scan(&id)
	if err != nil {
		return "", err
	}
	for _, h := range snap.Holdings {
		if _, err := tx.Exec(ctx, `
			INSERT INTO etf_holdings (snapshot_id, name, isin, ticker, country, sector, asset_class, currency, weight, rank)
			VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
			id, h.Name, h.ISIN, h.Ticker, h.Country, h.Sector, h.AssetClass, h.Currency, h.Weight, h.Rank); err != nil {
			return "", err
		}
	}
	for _, e := range snap.Exposures {
		if _, err := tx.Exec(ctx, `
			INSERT INTO etf_exposure_values (snapshot_id, dimension, label, weight)
			VALUES ($1::uuid, $2, $3, $4)
			ON CONFLICT (snapshot_id, dimension, label) DO UPDATE SET weight=EXCLUDED.weight`,
			id, e.Dimension, e.Label, e.Weight); err != nil {
			return "", err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return "", err
	}
	return id, nil
}

func (s *Store) GetLatestSnapshot(ctx context.Context, instrumentID string) (*model.ETFSnapshot, error) {
	snap := model.ETFSnapshot{InstrumentID: instrumentID}
	var asOf *time.Time
	err := s.Pool.QueryRow(ctx, `
		SELECT id::text, as_of_date, source, source_url, holdings_coverage, holdings_complete, fetched_at
		FROM etf_snapshots WHERE instrument_id::text=$1
		ORDER BY fetched_at DESC, id DESC LIMIT 1`, instrumentID).
		Scan(&snap.ID, &asOf, &snap.Source, &snap.SourceURL, &snap.HoldingsCoverage, &snap.HoldingsComplete, &snap.FetchedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if asOf != nil {
		snap.AsOfDate = asOf.Format("2006-01-02")
	}

	rows, err := s.Pool.Query(ctx, `SELECT name, isin, ticker, country, sector, asset_class, currency, weight, rank FROM etf_holdings WHERE snapshot_id=$1::uuid ORDER BY rank`, snap.ID)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var h model.ETFHolding
		if err := rows.Scan(&h.Name, &h.ISIN, &h.Ticker, &h.Country, &h.Sector, &h.AssetClass, &h.Currency, &h.Weight, &h.Rank); err != nil {
			rows.Close()
			return nil, err
		}
		snap.Holdings = append(snap.Holdings, h)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}

	rows, err = s.Pool.Query(ctx, `SELECT dimension, label, weight FROM etf_exposure_values WHERE snapshot_id=$1::uuid ORDER BY dimension, weight DESC`, snap.ID)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var e model.ETFExposureValue
		if err := rows.Scan(&e.Dimension, &e.Label, &e.Weight); err != nil {
			rows.Close()
			return nil, err
		}
		snap.Exposures = append(snap.Exposures, e)
	}
	rows.Close()
	return &snap, rows.Err()
}
