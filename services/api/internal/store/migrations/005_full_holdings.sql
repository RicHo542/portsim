-- Full holdings from issuer files carry their own classifications, and snapshots
-- record whether the holdings list is the whole book or just a top-N excerpt.
ALTER TABLE etf_holdings ADD COLUMN IF NOT EXISTS ticker TEXT NOT NULL DEFAULT '';
ALTER TABLE etf_holdings ADD COLUMN IF NOT EXISTS country TEXT NOT NULL DEFAULT '';
ALTER TABLE etf_holdings ADD COLUMN IF NOT EXISTS sector TEXT NOT NULL DEFAULT '';
ALTER TABLE etf_holdings ADD COLUMN IF NOT EXISTS asset_class TEXT NOT NULL DEFAULT '';
ALTER TABLE etf_holdings ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT '';
ALTER TABLE etf_snapshots ADD COLUMN IF NOT EXISTS holdings_complete BOOLEAN NOT NULL DEFAULT FALSE;
