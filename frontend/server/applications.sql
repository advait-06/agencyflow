-- Marketplace login database only
CREATE TABLE IF NOT EXISTS seller_applications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 shop text NOT NULL, contact text NOT NULL, phone text NOT NULL, email text NOT NULL,
 address text NOT NULL, goods text NOT NULL, password_hash text,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 submitted timestamptz NOT NULL DEFAULT now(), reviewed timestamptz,
 reviewer uuid REFERENCES admin_users(id), reason text, slot text UNIQUE,
 CHECK((status='approved')=(slot IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS seller_open_email ON seller_applications(email) WHERE status!='rejected';
CREATE UNIQUE INDEX IF NOT EXISTS seller_open_shop ON seller_applications(lower(shop)) WHERE status!='rejected';
