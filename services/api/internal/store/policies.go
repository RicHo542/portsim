package store

import (
	"context"
	"errors"
	"github.com/jackc/pgx/v5"
	"portsim/api/internal/model"
)

// ---------- Rebalance policies ----------

func (s *Store) GetPolicy(ctx context.Context, portfolioID string) (*model.RebalancePolicy, error) {
	p := model.RebalancePolicy{
		PortfolioID: portfolioID,
		Targets:     make([]model.TargetWeight, 0),
		Constraints: make([]model.ExposureConstraint, 0),
	}
	err := s.Pool.QueryRow(ctx, `
		SELECT schedule, band_type, band_value, min_trade, cost_bps
		FROM rebalance_policies WHERE portfolio_id::text=$1`, portfolioID).
		Scan(&p.Schedule, &p.BandType, &p.BandValue, &p.MinTrade, &p.CostBps)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}

	rows, err := s.Pool.Query(ctx, `SELECT instrument_id::text, target_weight FROM rebalance_targets WHERE portfolio_id::text=$1 ORDER BY target_weight DESC`, portfolioID)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var t model.TargetWeight
		if err := rows.Scan(&t.InstrumentID, &t.Weight); err != nil {
			rows.Close()
			return nil, err
		}
		p.Targets = append(p.Targets, t)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}

	rows, err = s.Pool.Query(ctx, `
		SELECT id::text, dimension, label, min_weight, max_weight
		FROM exposure_constraints WHERE portfolio_id::text=$1 ORDER BY dimension, label`, portfolioID)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var c model.ExposureConstraint
		if err := rows.Scan(&c.ID, &c.Dimension, &c.Label, &c.MinWeight, &c.MaxWeight); err != nil {
			rows.Close()
			return nil, err
		}
		p.Constraints = append(p.Constraints, c)
	}
	rows.Close()
	return &p, rows.Err()
}

func (s *Store) SavePolicy(ctx context.Context, p model.RebalancePolicy) (*model.RebalancePolicy, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	if _, err := tx.Exec(ctx, `
		INSERT INTO rebalance_policies (portfolio_id, schedule, band_type, band_value, min_trade, cost_bps, updated_at)
		VALUES ($1::uuid,$2,$3,$4,$5,$6,now())
		ON CONFLICT (portfolio_id) DO UPDATE SET
			schedule=EXCLUDED.schedule, band_type=EXCLUDED.band_type, band_value=EXCLUDED.band_value,
			min_trade=EXCLUDED.min_trade, cost_bps=EXCLUDED.cost_bps, updated_at=now()`,
		p.PortfolioID, p.Schedule, p.BandType, p.BandValue, p.MinTrade, p.CostBps); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM rebalance_targets WHERE portfolio_id::text=$1`, p.PortfolioID); err != nil {
		return nil, err
	}
	for _, t := range p.Targets {
		if _, err := tx.Exec(ctx, `INSERT INTO rebalance_targets (portfolio_id, instrument_id, target_weight) VALUES ($1::uuid,$2::uuid,$3)`,
			p.PortfolioID, t.InstrumentID, t.Weight); err != nil {
			return nil, err
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM exposure_constraints WHERE portfolio_id::text=$1`, p.PortfolioID); err != nil {
		return nil, err
	}
	for _, c := range p.Constraints {
		if _, err := tx.Exec(ctx, `
			INSERT INTO exposure_constraints (portfolio_id, dimension, label, min_weight, max_weight)
			VALUES ($1::uuid,$2,$3,$4,$5)`, p.PortfolioID, c.Dimension, c.Label, c.MinWeight, c.MaxWeight); err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return s.GetPolicy(ctx, p.PortfolioID)
}
