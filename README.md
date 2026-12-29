# AgencyFlow

Multi-agency wholesale ordering platform. Customers browse agencies and
products and place orders without an account. Orders are stored in
PostgreSQL and shown in the admin dashboard. WhatsApp is optional and used
only for click-to-chat share links.

## Current hosted version

The hosted store uses the Node.js API under frontend/server and the shared PostgreSQL migrations through 0006. Read [the release guide](docs/RELEASE.md) for Amplify, Neon and owner provisioning. The Docker instructions below run the original FastAPI implementation for comparison.

The storefront supports choosing a wholesale pack directly on each card, a shared cart across agencies and separate customer accounts. Super admins control totals from Settings. Admins can print priced summaries or packing slips from Orders.

## FastAPI reference status

- [x] Phase 1: foundation (Docker Compose, PostgreSQL, models, config, health check)
- [x] Phase 2: admin login with expiring sessions, agency and category management, Alembic migrations
- [x] Phase 3: brands, products, variants, availability, price history, image URL checks, demo seed
- [x] Phase 4: customer marketplace and order submission
- [x] Phase 5: order management, status history, admin dashboard, customer directory, alerts
- [x] Phase 6: reports, demo data, final test pass (see docs/TESTING.md)
- [x] Phase 7: administrator accounts and roles, customer accounts, catalogue management, database tools, security hardening, backup guide

## Quick start (Docker)

Two settings files, two jobs:

- `.env` (project root): database settings only. Docker Compose reads it.
- `backend/.env`: application settings and the admin password hash. Docker mounts
  it into the API container. Compose never reads it, so the `$` characters in the
  password hash are safe.

1. Create the database settings and set `POSTGRES_PASSWORD` (letters, digits, `-`, `_`):

       cp .env.example .env

2. Create the application settings:

       cp backend/.env.example backend/.env

3. Generate the admin password hash. This prints one line with single quotes already in place:

       docker compose run --rm --no-deps -it api python -m scripts.hash_admin_password

   Replace the `ADMIN_PASSWORD_HASH=` line in `backend/.env` with the printed line, and
   set `SESSION_SECRET` to a long random value (see the comment in the file).

4. Check the configuration before starting (no secrets are printed):

       docker compose run --rm --no-deps api python -m scripts.check_config

5. Start everything. Migrations run automatically:

       docker compose up --build

6. Check it is running:

       curl http://localhost:8000/api/health

7. Optional demo data (Fortune Oil Agency with placeholder prices):

       docker compose exec api python -m scripts.seed_demo

Configuration rules:

- `CORS_ORIGINS` is a comma-separated list of origins, for example
  `http://localhost:5173,https://shop.example.com`. Use scheme and host only.
- Keep `ADMIN_PASSWORD_HASH` in single quotes in `backend/.env`.
- Do not put password hashes in the root `.env`.
- The app refuses to start with a malformed hash or a placeholder session secret, and says which setting is wrong.

Full API reference: `docs/API.md`. Plan for server-side session revocation: `docs/SESSION_REVOCATION_PLAN.md`.

## Run tests

Needs PostgreSQL with a database named `agencyflow_test` (or set `TEST_DATABASE_URL`).
The Compose tests run automatically when Docker Compose is installed:

    cd backend && pip install -r requirements-dev.txt && pytest

## Run locally (phase 1)

1. Create the environment file:

       cp backend/.env.example backend/.env

2. Generate an admin password hash and paste it into `ADMIN_PASSWORD_HASH`:

       python3 -c "import bcrypt,getpass; print(bcrypt.hashpw(getpass.getpass('Admin password: ').encode(), bcrypt.gensalt()).decode())"

   Set `SESSION_SECRET` to a long random string.

3. Start PostgreSQL and the API:

       docker compose up --build

4. Check that it works:

       curl http://localhost:8000/api/health

   Expected response: `{"status":"ok","platform":"AgencyFlow","currency":"INR"}`

## Design notes

- Money uses NUMERIC. Customers see order totals only when enabled in Settings. Only the admin
  API returns `internal_value` and `line_amount`.
- Order items snapshot agency, product, variant, pack contents and price.
- Shops are matched by normalised 10-digit mobile number only.
- Notifications go through `app/notifications/base.py`. The default
  `NullNotifier` does nothing, so no WhatsApp setup is needed.

## Phase 2: admin API

Start the stack (migrations run automatically on start):

    docker compose up --build

Log in and get a token (valid for SESSION_TTL_HOURS):

    curl -X POST http://localhost:8000/api/admin/login \
      -H 'content-type: application/json' -d '{"password":"YOUR_PASSWORD"}'

Use the token on admin routes:

    curl http://localhost:8000/api/admin/agencies -H "authorization: Bearer TOKEN"

Routes:

- `POST /api/admin/login`, `GET /api/admin/session`
- `GET|POST /api/admin/agencies`, `GET|PATCH /api/admin/agencies/{id}`
- `GET|POST /api/admin/categories`, `GET|PATCH /api/admin/categories/{id}`

Behaviour to know about:

- Slugs are generated from names and never change after creation.
- Categories have two levels: categories and subcategories. Deeper nesting
  and cycles are rejected.
- Categories and agencies are deactivated, not deleted, so history is kept.
- Five failed logins from one address block further attempts for 15 minutes.
- Logout is client-side: discard the token. Tokens cannot be revoked before
  they expire.

Running the tests (needs a PostgreSQL database named `agencyflow_test`, or set
TEST_DATABASE_URL):

    cd backend && pytest

Creating a migration after changing models:

    cd backend && alembic revision --autogenerate -m "describe change"

Note: autogenerate does not create sequences. Add `op.execute` for any new
sequence by hand, as in `0001_initial_schema.py`.

## Phase 3 notes

- Brands belong to one agency. Products can only use brands from their own agency.
- A product's category must be top-level. Its subcategory must belong to that category.
- Changing a category clears the subcategory. Changing an agency clears the brand.
- Price changes are logged with old price, new price, and timestamp. Only actual changes are logged.
- Order snapshots are never changed by catalogue edits.
- The Fortune Oil data comes only from `scripts/seed_demo.py`. The application code does not depend on it.
- Migration `0002` converts the old free-text product brand into brand rows and keeps the data reversible.

## Customer storefront (phase 4)

The React storefront lives in `frontend/`. Run the backend first, then:

    cd frontend
    npm install
    npm run dev          # http://localhost:5173

Backend on Docker Compose (`docker compose up --build`) listens on port 8000, which the
frontend proxies. Demo data (optional): `docker compose exec api python -m scripts.seed_demo`.

Frontend checks:

    npm run typecheck && npm test && npm run build

Live backend checks (the backend must be running, and E2E_ADMIN_PASSWORD must be its admin password):

    E2E_API_URL=http://localhost:8000 E2E_ADMIN_PASSWORD='...' npm run test:live

See `frontend/README.md` for details.

## Admin dashboard (phase 5)

The dashboard is at `/admin` in the same React app. It is loaded only when someone visits `/admin`,
so the customer storefront does not download it.

    cd frontend && npm run dev     # then open http://localhost:5173/admin/login

Sign in with the admin password. The session lasts for the current browser tab and ends when the
tab closes or the server ends it.

What it covers:

- Overview: counts by status, orders today, and active sales value (excluding cancelled orders).
- Orders: search by order number, shop or mobile, filter by status, agency and date. Order pages show
  items, internal values, the status history, and the valid next steps. Cancelling asks for
  confirmation first.
- Customers: one row per mobile number, with totals and cumulative purchases by size.
- Alerts: a bell that shows new orders and refreshes every 30 seconds.

The customer order total is optional. Internal reporting fields stay in the admin API.

Live admin test (needs the backend and the admin password):

    E2E_API_URL=http://localhost:8000 E2E_ADMIN_PASSWORD='...' npm run test:live

## Reports (phase 6)

Open `/admin/reports` after signing in. Presets cover the last 7, 30 and 90 days and the last year.
Custom ranges can go back up to three years. Reports show internal order value, orders and units,
sales by day, the most ordered products and sizes, agency performance, customer frequency, and
repeat-customer rates. All figures are calculated from stored orders.

Demo data (optional, run once):

    docker compose exec api python -m scripts.seed_demo --orders

Final test results and the acceptance checklist are in `docs/TESTING.md`.


---

# Phase 7: accounts, administration and operations

Documentation:
- `docs/AUTHENTICATION.md`: how sign-in, sessions, roles and lockout work.
- `docs/BACKUP_RESTORE.md`: backing up, checking and restoring PostgreSQL, and migrations.
- `docs/TESTING.md`: test results and the acceptance checklist.

## 1. Start the system

    cp .env.example .env                        # set POSTGRES_PASSWORD
    cp backend/.env.example backend/.env        # set SESSION_SECRET; set COOKIE_SECURE=true in production
    docker compose up --build -d                # the API applies migrations when it starts

## 2. Create the first administrator

Run this once. It prompts for the password, so the password never appears in your shell history:

    docker compose run --rm --no-deps -it api python -m scripts.create_admin \
      --email owner@yourstore.example --name "Store Owner"

The command refuses to run when an active super admin already exists. Use the dashboard to add
more people. To import the single-password login from before phase 7 instead, use
`--from-legacy-hash` (the password is upgraded to Argon2id on first sign-in).

## 3. Sign in to the dashboard

Open `http://localhost:5173/admin/login` (development) or your production address `/admin/login`,
and sign in with the email and password above. Lock-out happens after five wrong passwords, for 15
minutes.

## 4. Manage the catalogue

- **Agencies:** create, edit, search, and deactivate. Deactivate instead of deleting once an agency has products.
- **Brands:** each brand belongs to one agency. Products can only use a brand from their own agency.
- **Categories:** a category, and subcategories inside it. Two levels only. Edit names and descriptions.
- **Products:** choose the agency, category, optional subcategory and brand. Add a description and an
  image URL (the Check image button shows whether it loads). Hide a product without losing its history.
- **Sizes (variants):** on a product page, add each size: its name, the unit you sell it in (Box,
  Carton, Tin, Case, Bag, or any word you type), its pack contents, and its price per unit.
  Customers order whole units.
- **Changing wholesale prices:** edit the size and change its price. Every change is recorded, and
  History shows the old and new price, when it changed, and who changed it. Orders already placed keep the price they were placed at.
- **Deletion:** a record that orders or price history refers to cannot be deleted. The dashboard says
  so and suggests deactivating it instead.

## 5. Manage administrator accounts (super admin)

Administrator accounts → New administrator. Choose a role:
- **Admin:** catalogue, orders, customers and reports.
- **Super admin:** everything, including accounts and the database page.

Set a temporary password for someone who has forgotten theirs; their other sessions are then signed
out. Ask them to change it at once under Settings. You cannot change your own role or disable yourself,
and at least one super admin must remain.

## 6. Customers

Customers register at `/account/register` with their shop name, owner's name, mobile number, optional
email and a password. They sign in at `/account/login` with their mobile number. Each mobile number
has one account. Only orders placed while signed in appear in account history.

In the dashboard, Customers shows each shop's account status. You can disable a customer's sign-in;
they are signed out at once and their orders are kept. Password reset is not available yet, because
no SMS, WhatsApp or e-mail delivery is configured. Customers are told to contact the store.

## 7. Database connection

Inside Docker, the API connects to host `db`, port `5432`. The database port is not published to your
machine, which is the safer default. To open a psql shell in the database container:

    docker compose exec db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"

The dashboard's Database page (super admin) shows the database name, the server version, the schema
revision and row counts. It has no SQL console, and its only maintenance action removes long-expired session records.

## 8. Migrations

    docker compose exec api alembic current      # the revision in use
    docker compose exec api alembic upgrade head # apply pending migrations (also run at start-up)

Migrations never drop existing data. Take a backup first (see `docs/BACKUP_RESTORE.md`).

## 9. Backup and restore

See `docs/BACKUP_RESTORE.md`. Short version:

    docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > agencyflow-$(date +%Y%m%d).dump

Test restores into a scratch database regularly. A backup you have not restored is not yet a backup.

## 10. Run the tests

    cd backend && pip install -r requirements-dev.txt && pytest
    cd frontend && npm install && npm test && npm run typecheck && npm run build

Live tests (needs a running API and an administrator account):

    cd frontend && E2E_API_URL=http://localhost:8000 E2E_ADMIN_EMAIL=owner@yourstore.example \
      E2E_ADMIN_PASSWORD='...' npm run test:live

Use a test database for live tests, never production.

## 11. Production security checklist

- [ ] `COOKIE_SECURE=true`, served only over HTTPS, with a valid certificate.
- [ ] `SESSION_SECRET` is at least 32 random characters and is not reused anywhere else.
- [ ] `CORS_ORIGINS` lists only your https:// storefront and dashboard origins. No wildcards.
- [ ] The first super admin was created with `create_admin`, and a strong, unique password.
- [ ] Every administrator has a personal account. No one shares a login.
- [ ] Only the minimum number of super admins exist.
- [ ] The database port is not reachable from the internet. Only the API container can reach it.
- [ ] `ADMIN_PASSWORD_HASH` is removed once the legacy import is done (it is no longer used for sign-in).
- [ ] Nightly backups run, are stored off the server, and a restore has been tested this month.
- [ ] The API runs as a single process, or the login throttles are moved to a shared store.
- [ ] `check_config` reports no warnings: `docker compose exec api python -m scripts.check_config`.
- [ ] Logs do not contain passwords, tokens or session values (none are written by this application).
- [ ] The server is patched, and Docker images are rebuilt regularly.
