-- Run in each seller database after AgencyFlow migrations. Customer login remains central.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS market_account uuid;
CREATE INDEX IF NOT EXISTS market_orders_by_customer ON orders(market_account,created_at);
