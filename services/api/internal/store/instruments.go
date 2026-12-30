package store

import (
	"context"
	"errors"
	"github.com/jackc/pgx/v5"
	"portsim/api/internal/model"
	"strings"
)

// ---------- Instruments ----------

const instrumentCols = `id::text, kind, symbol, name, isin, exchange, currency, provider, provider_symbol, region, country, sector, company_key`

func scanInstrument(row pgx.Row) (model.Instrument, error) {
	var in model.Instrument
	err := row.Scan(&in.ID, &in.Kind, &in.Symbol, &in.Name, &in.ISIN, &in.Exchange, &in.Currency,
		&in.Provider, &in.ProviderSymbol, &in.Region, &in.Country, &in.Sector, &in.CompanyKey)
	return in, err
}

func (s *Store) ListInstruments(ctx context.Context, query string, includeCash bool) ([]model.Instrument, error) {
	q := strings.TrimSpace(query)
	rows, err := s.Pool.Query(ctx, `
		SELECT `+instrumentCols+`
		FROM instruments
		WHERE ($1 = '' OR name ILIKE '%' || $1 || '%' OR symbol ILIKE '%' || $1 || '%' OR isin ILIKE '%' || $1 || '%')
		  AND ($2 OR kind <> 'cash')
		ORDER BY CASE kind WHEN 'cash' THEN 2 WHEN 'etf' THEN 0 ELSE 1 END, name`, q, includeCash)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.Instrument, 0)
	for rows.Next() {
		in, err := scanInstrument(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, in)
	}
	return out, rows.Err()
}

func (s *Store) GetInstrument(ctx context.Context, id string) (*model.Instrument, error) {
	in, err := scanInstrument(s.Pool.QueryRow(ctx, `SELECT `+instrumentCols+` FROM instruments WHERE id::text = $1`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &in, nil
}

func (s *Store) FindInstrumentByProviderSymbol(ctx context.Context, provider, symbol string) (*model.Instrument, error) {
	in, err := scanInstrument(s.Pool.QueryRow(ctx,
		`SELECT `+instrumentCols+` FROM instruments WHERE provider = $1 AND upper(provider_symbol) = upper($2)`, provider, symbol))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &in, nil
}

func (s *Store) InsertInstrument(ctx context.Context, in model.Instrument) (model.Instrument, error) {
	row := s.Pool.QueryRow(ctx, `
		INSERT INTO instruments (kind, symbol, name, isin, exchange, currency, provider, provider_symbol, region, country, sector, company_key)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
		RETURNING `+instrumentCols,
		in.Kind, in.Symbol, in.Name, in.ISIN, in.Exchange, in.Currency, in.Provider, in.ProviderSymbol,
		in.Region, in.Country, in.Sector, in.CompanyKey)
	out, err := scanInstrument(row)
	return out, err
}

func (s *Store) UpdateInstrumentISIN(ctx context.Context, id, isin string) error {
	tag, err := s.Pool.Exec(ctx, `
		UPDATE instruments SET isin=$2, updated_at=now()
		WHERE id::text=$1`, id, isin)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) UpdateInstrumentProfile(ctx context.Context, in model.Instrument) error {
	_, err := s.Pool.Exec(ctx, `
		UPDATE instruments SET name=$2, region=$3, country=$4, sector=$5, company_key=$6, updated_at=now()
		WHERE id::text=$1`, in.ID, in.Name, in.Region, in.Country, in.Sector, in.CompanyKey)
	return err
}

// InstrumentUsage returns the names of portfolios that hold this instrument
// or list it as a rebalance target.
func (s *Store) InstrumentUsage(ctx context.Context, id string) ([]string, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT DISTINCT p.name
		FROM portfolios p
		WHERE EXISTS (SELECT 1 FROM portfolio_holdings h WHERE h.portfolio_id = p.id AND h.instrument_id::text = $1)
		   OR EXISTS (SELECT 1 FROM rebalance_targets t WHERE t.portfolio_id = p.id AND t.instrument_id::text = $1)
		ORDER BY p.name`, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	names := make([]string, 0)
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, err
		}
		names = append(names, name)
	}
	return names, rows.Err()
}

// DeleteInstrument removes an instrument; its price bars, ETF snapshots and
// snapshot holdings/exposures cascade via foreign keys.
func (s *Store) DeleteInstrument(ctx context.Context, id string) error {
	tag, err := s.Pool.Exec(ctx, `DELETE FROM instruments WHERE id::text=$1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) CashInstrument(ctx context.Context, currency string) (model.Instrument, error) {
	in, err := scanInstrument(s.Pool.QueryRow(ctx,
		`SELECT `+instrumentCols+` FROM instruments WHERE kind='cash' AND currency=$1`, currency))
	if err == nil {
		return in, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return model.Instrument{}, err
	}
	return s.InsertInstrument(ctx, model.Instrument{
		Kind: "cash", Symbol: "CASH", Name: "Cash (" + currency + ")", Currency: currency,
		Provider: "cash", ProviderSymbol: "CASH-" + currency, Exchange: "CASH",
	})
}

func (s *Store) CountInstruments(ctx context.Context) (int, error) {
	var n int
	err := s.Pool.QueryRow(ctx, `SELECT count(*) FROM instruments WHERE kind <> 'cash'`).Scan(&n)
	return n, err
}

func prefixedInstrumentCols(alias string) string {
	parts := strings.Split(instrumentCols, ", ")
	for i, p := range parts {
		if strings.HasPrefix(p, "id::text") {
			parts[i] = alias + "." + p
		} else {
			parts[i] = alias + "." + p
		}
	}
	return strings.Join(parts, ", ")
}
