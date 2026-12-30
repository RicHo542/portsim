package store

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/jackc/pgx/v5"
	"portsim/api/internal/model"
)

// ---------- Portfolios ----------

func scanPortfolio(row pgx.Row) (model.Portfolio, error) {
	var p model.Portfolio
	var overrides []byte
	err := row.Scan(&p.ID, &p.Name, &p.BaseCurrency, &p.InitialCapital, &p.MonthlyContribution,
		&p.TargetAmount, &p.TargetYears, &p.ProjectionLookbackYears, &p.ProjectionWindowMode, &overrides, &p.Revision, &p.CreatedAt, &p.UpdatedAt,
		&p.Favorite, &p.Tags)
	if err != nil {
		return p, err
	}
	p.GrowthOverrides = map[string]float64{}
	if len(overrides) > 0 {
		_ = json.Unmarshal(overrides, &p.GrowthOverrides)
	}
	if p.Tags == nil {
		p.Tags = []string{}
	}
	return p, nil
}

const portfolioCols = `id::text, name, base_currency, initial_capital, monthly_contribution, target_amount, target_years, projection_lookback_years, projection_window_mode, growth_overrides, revision, created_at, updated_at, favorite, tags`

func (s *Store) loadHoldings(ctx context.Context, portfolioID string) ([]model.PortfolioHolding, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT `+prefixedInstrumentCols("i")+`, h.weight
		FROM portfolio_holdings h JOIN instruments i ON i.id = h.instrument_id
		WHERE h.portfolio_id::text = $1
		ORDER BY h.weight DESC, i.name`, portfolioID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.PortfolioHolding, 0)
	for rows.Next() {
		var h model.PortfolioHolding
		if err := rows.Scan(&h.Instrument.ID, &h.Instrument.Kind, &h.Instrument.Symbol, &h.Instrument.Name,
			&h.Instrument.ISIN, &h.Instrument.Exchange, &h.Instrument.Currency, &h.Instrument.Provider,
			&h.Instrument.ProviderSymbol, &h.Instrument.Region, &h.Instrument.Country, &h.Instrument.Sector,
			&h.Instrument.CompanyKey, &h.Weight); err != nil {
			return nil, err
		}
		out = append(out, h)
	}
	return out, rows.Err()
}

func (s *Store) ListPortfolios(ctx context.Context) ([]model.Portfolio, error) {
	rows, err := s.Pool.Query(ctx, `SELECT `+portfolioCols+` FROM portfolios ORDER BY updated_at DESC`)
	if err != nil {
		return nil, err
	}
	out := make([]model.Portfolio, 0)
	for rows.Next() {
		p, err := scanPortfolio(rows)
		if err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, p)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for i := range out {
		h, err := s.loadHoldings(ctx, out[i].ID)
		if err != nil {
			return nil, err
		}
		out[i].Holdings = h
	}
	return out, nil
}

func (s *Store) GetPortfolio(ctx context.Context, id string) (*model.Portfolio, error) {
	p, err := scanPortfolio(s.Pool.QueryRow(ctx, `SELECT `+portfolioCols+` FROM portfolios WHERE id::text=$1`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	h, err := s.loadHoldings(ctx, p.ID)
	if err != nil {
		return nil, err
	}
	p.Holdings = h
	return &p, nil
}

func (s *Store) CreatePortfolio(ctx context.Context, p model.Portfolio) (*model.Portfolio, error) {
	overrides, _ := json.Marshal(p.GrowthOverrides)
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	tags := p.Tags
	if tags == nil {
		tags = []string{}
	}
	var id string
	err = tx.QueryRow(ctx, `
		INSERT INTO portfolios (name, base_currency, initial_capital, monthly_contribution, target_amount, target_years, projection_lookback_years, projection_window_mode, growth_overrides, favorite, tags)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11) RETURNING id::text`,
		p.Name, p.BaseCurrency, p.InitialCapital, p.MonthlyContribution, p.TargetAmount, p.TargetYears,
		p.ProjectionLookbackYears, p.ProjectionWindowMode, string(overrides), p.Favorite, tags).Scan(&id)
	if err != nil {
		return nil, err
	}
	for _, h := range p.Holdings {
		if _, err := tx.Exec(ctx, `INSERT INTO portfolio_holdings (portfolio_id, instrument_id, weight) VALUES ($1::uuid,$2::uuid,$3)`,
			id, h.Instrument.ID, h.Weight); err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return s.GetPortfolio(ctx, id)
}

func (s *Store) UpdatePortfolio(ctx context.Context, p model.Portfolio) (*model.Portfolio, error) {
	overrides, _ := json.Marshal(p.GrowthOverrides)
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	tags := p.Tags
	if tags == nil {
		tags = []string{}
	}
	var newRevision int
	err = tx.QueryRow(ctx, `
		UPDATE portfolios SET name=$2, base_currency=$3, initial_capital=$4, monthly_contribution=$5,
			target_amount=$6, target_years=$7, projection_lookback_years=$8, projection_window_mode=$9,
			growth_overrides=$10::jsonb, favorite=$12, tags=$13, revision=revision+1, updated_at=now()
		WHERE id::text=$1 AND revision=$11
		RETURNING revision`,
		p.ID, p.Name, p.BaseCurrency, p.InitialCapital, p.MonthlyContribution, p.TargetAmount,
		p.TargetYears, p.ProjectionLookbackYears, p.ProjectionWindowMode, string(overrides), p.Revision, p.Favorite, tags).Scan(&newRevision)
	if errors.Is(err, pgx.ErrNoRows) {
		var exists bool
		if e := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM portfolios WHERE id::text=$1)`, p.ID).Scan(&exists); e != nil {
			return nil, e
		}
		if !exists {
			return nil, ErrNotFound
		}
		return nil, ErrConflict
	}
	if err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM portfolio_holdings WHERE portfolio_id::text=$1`, p.ID); err != nil {
		return nil, err
	}
	for _, h := range p.Holdings {
		if _, err := tx.Exec(ctx, `INSERT INTO portfolio_holdings (portfolio_id, instrument_id, weight) VALUES ($1::uuid,$2::uuid,$3)`,
			p.ID, h.Instrument.ID, h.Weight); err != nil {
			return nil, err
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM rebalance_targets WHERE portfolio_id::text=$1 AND instrument_id NOT IN (
		SELECT instrument_id FROM portfolio_holdings WHERE portfolio_id::text=$1)`, p.ID); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return s.GetPortfolio(ctx, p.ID)
}

func (s *Store) DeletePortfolio(ctx context.Context, id string) error {
	tag, err := s.Pool.Exec(ctx, `DELETE FROM portfolios WHERE id::text=$1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// UpdatePortfolioMeta changes presentation metadata (favorite/tags) without
// bumping the revision or updated_at, so open analysis pages and drafts are not disrupted.
func (s *Store) UpdatePortfolioMeta(ctx context.Context, id string, favorite bool, tags []string) (*model.Portfolio, error) {
	if tags == nil {
		tags = []string{}
	}
	tag, err := s.Pool.Exec(ctx, `UPDATE portfolios SET favorite=$2, tags=$3 WHERE id::text=$1`, id, favorite, tags)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, ErrNotFound
	}
	return s.GetPortfolio(ctx, id)
}
