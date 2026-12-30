-- History-window policy for projection assumptions.
-- Existing portfolios inherit 'per_holding' so their projections do not change
-- unexpectedly; new portfolios default to a common window across holdings.
ALTER TABLE portfolios ADD COLUMN IF NOT EXISTS projection_window_mode TEXT NOT NULL DEFAULT 'per_holding';
ALTER TABLE portfolios ALTER COLUMN projection_window_mode SET DEFAULT 'common';
ALTER TABLE portfolios ALTER COLUMN projection_lookback_years SET DEFAULT 10;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'portfolios_projection_window_mode_check'
    ) THEN
        ALTER TABLE portfolios
            ADD CONSTRAINT portfolios_projection_window_mode_check
            CHECK (projection_window_mode IN ('common', 'per_holding'));
    END IF;
END $$;
