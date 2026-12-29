# Phase 7 audit and plan

## Audit of the phase 6 project (baseline: 155 backend tests, 75 frontend tests passing)

Admin authentication
- One password hash from the environment (`ADMIN_PASSWORD_HASH`, bcrypt), no admin accounts.
- Login issues a stateless HMAC token. Revocation is impossible before expiry.
- The admin frontend stores the token in `sessionStorage` and sends it as a Bearer header.
- Every admin router uses `require_admin` (a token check), with no roles.

Customers
- Customers exist only as rows in `customers` (keyed by normalised mobile, with shop name and
  order dates), created by the first order. There are no accounts, emails, owner names or passwords.
- Public ordering identifies the customer by the mobile number in the request body.

Migrations
- Linear chain 0001 to 0003. 0002 and 0003 include data backfills. Migration tests use the
  fixture that upgrades and downgrades the test database.

Tests
- Admin tests obtain their session from the Bearer-token helper. Several assert that protected
  routes return 401 without a token.

## Decisions

1. Admin and customer accounts live in new tables (`admin_users`, `customer_accounts`). Existing
   `customers` rows are untouched. A customer account links to a customer by unique foreign key, so a
   guest who registers with a mobile number already in use gets the same customer row (no duplicates).
2. Sessions are opaque random tokens. Only their SHA-256 hash is stored (`auth_sessions`). The token
   travels in an HTTP-only cookie: `agencyflow_admin` (SameSite=Strict) and `agencyflow_customer`
   (SameSite=Lax). `Secure` is controlled by `COOKIE_SECURE` and must be true in production.
3. Every session has a random CSRF token, returned in the login/session JSON (never in a cookie).
   State-changing requests that carry a session cookie must send it in `X-CSRF-Token`.
4. Passwords use Argon2id (argon2-cffi). Existing bcrypt hashes are accepted once and rehashed to
   Argon2id on the next successful login.
5. Lockout: five failed logins lock the account for 15 minutes (stored per account). The per-IP throttle
   is kept as an extra layer.
6. Roles: `super_admin` (everything, including user management and database tools) and `admin`
   (catalogue, orders, customers, reports). Enforced by dependencies on every admin route.
7. Forgot-password is NOT implemented: no SMS/WhatsApp/e-mail provider is configured. The config
   reports `password_reset_available: false` and the UI does not show the link.
8. Sensitive fields (password hashes, token hashes, CSRF values) never appear in API responses.
9. Existing order and customer flows stay public for guests. A signed-in customer's order must use
   their own registered mobile number.

## Migration plan (0004)

- Create `admin_users`, `auth_sessions`, `customer_accounts` with constraints and indexes.
- Add `categories.description` (nullable).
- No existing table is dropped, reset or rewritten. Existing customers, orders and history are untouched.
- Downgrade drops only the new tables and the new column.
- Verified against the development database containing real orders before release.

## Stage order

1 audit (this document), 2 models and migration, 3 admin authentication, 4 customer authentication,
5 admin CRUD additions, 6 customer frontend, 7 admin management frontend, 8 security hardening,
9 regression testing, 10 documentation and packaging.
