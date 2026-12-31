-- Allow exchange-traded products that Yahoo reports outside ETF/EQUITY, such as
-- gold ETCs typed as MUTUALFUND (e.g. EUWAX Gold II, DE000EWG2LD7), as 'other'.
ALTER TABLE instruments DROP CONSTRAINT IF EXISTS instruments_kind_check;
ALTER TABLE instruments ADD CONSTRAINT instruments_kind_check
    CHECK (kind IN ('stock', 'etf', 'other', 'cash'));
