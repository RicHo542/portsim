CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS instruments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind TEXT NOT NULL CHECK (kind IN ('stock', 'etf', 'cash')),
    symbol TEXT NOT NULL,
    name TEXT NOT NULL,
    isin TEXT NOT NULL DEFAULT '',
    exchange TEXT NOT NULL DEFAULT '',
    currency TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT '',
    provider_symbol TEXT NOT NULL DEFAULT '',
    region TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT '',
    sector TEXT NOT NULL DEFAULT '',
    company_key TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS instruments_provider_symbol_uq
    ON instruments (provider, provider_symbol) WHERE provider <> '';
CREATE UNIQUE INDEX IF NOT EXISTS instruments_cash_currency_uq
    ON instruments (currency) WHERE kind = 'cash';

CREATE TABLE IF NOT EXISTS price_bars (
    instrument_id UUID NOT NULL REFERENCES instruments(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    close DOUBLE PRECISION NOT NULL,
    adj_close DOUBLE PRECISION NOT NULL,
    volume DOUBLE PRECISION NOT NULL DEFAULT 0,
    source TEXT NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (instrument_id, date)
);

CREATE TABLE IF NOT EXISTS fx_rates (
    base_currency TEXT NOT NULL,
    quote_currency TEXT NOT NULL,
    date DATE NOT NULL,
    rate DOUBLE PRECISION NOT NULL,
    source TEXT NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (base_currency, quote_currency, date)
);

CREATE TABLE IF NOT EXISTS etf_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    instrument_id UUID NOT NULL REFERENCES instruments(id) ON DELETE CASCADE,
    as_of_date DATE,
    source TEXT NOT NULL,
    source_url TEXT NOT NULL DEFAULT '',
    holdings_coverage DOUBLE PRECISION NOT NULL DEFAULT 0,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS etf_snapshots_latest_idx
    ON etf_snapshots (instrument_id, fetched_at DESC);

CREATE TABLE IF NOT EXISTS etf_holdings (
    snapshot_id UUID NOT NULL REFERENCES etf_snapshots(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    isin TEXT NOT NULL DEFAULT '',
    weight DOUBLE PRECISION NOT NULL,
    rank INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (snapshot_id, rank)
);

CREATE TABLE IF NOT EXISTS etf_exposure_values (
    snapshot_id UUID NOT NULL REFERENCES etf_snapshots(id) ON DELETE CASCADE,
    dimension TEXT NOT NULL CHECK (dimension IN ('country', 'sector')),
    label TEXT NOT NULL,
    weight DOUBLE PRECISION NOT NULL,
    PRIMARY KEY (snapshot_id, dimension, label)
);

CREATE TABLE IF NOT EXISTS portfolios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    base_currency TEXT NOT NULL DEFAULT 'EUR',
    initial_capital DOUBLE PRECISION NOT NULL DEFAULT 10000,
    monthly_contribution DOUBLE PRECISION NOT NULL DEFAULT 0,
    target_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
    target_years INTEGER NOT NULL DEFAULT 20,
    projection_lookback_years INTEGER NOT NULL DEFAULT 5,
    growth_overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
    revision INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS portfolio_holdings (
    portfolio_id UUID NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
    instrument_id UUID NOT NULL REFERENCES instruments(id),
    weight DOUBLE PRECISION NOT NULL CHECK (weight >= 0),
    PRIMARY KEY (portfolio_id, instrument_id)
);

CREATE TABLE IF NOT EXISTS rebalance_policies (
    portfolio_id UUID PRIMARY KEY REFERENCES portfolios(id) ON DELETE CASCADE,
    schedule TEXT NOT NULL DEFAULT 'quarterly' CHECK (schedule IN ('monthly', 'quarterly', 'semiannual', 'annual')),
    band_type TEXT NOT NULL DEFAULT 'absolute' CHECK (band_type IN ('absolute', 'relative')),
    band_value DOUBLE PRECISION NOT NULL DEFAULT 0.05,
    min_trade DOUBLE PRECISION NOT NULL DEFAULT 0,
    cost_bps DOUBLE PRECISION NOT NULL DEFAULT 10,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rebalance_targets (
    portfolio_id UUID NOT NULL REFERENCES rebalance_policies(portfolio_id) ON DELETE CASCADE,
    instrument_id UUID NOT NULL REFERENCES instruments(id),
    target_weight DOUBLE PRECISION NOT NULL CHECK (target_weight >= 0),
    PRIMARY KEY (portfolio_id, instrument_id)
);

CREATE TABLE IF NOT EXISTS exposure_constraints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    portfolio_id UUID NOT NULL REFERENCES rebalance_policies(portfolio_id) ON DELETE CASCADE,
    dimension TEXT NOT NULL CHECK (dimension IN ('region', 'country', 'sector', 'company')),
    label TEXT NOT NULL,
    min_weight DOUBLE PRECISION,
    max_weight DOUBLE PRECISION
);
