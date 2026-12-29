# AgencyFlow on Amplify Basic and Neon Free

The live application uses React and a Node.js 24 API in frontend/server. The FastAPI reference and Alembic migrations live under backend. Do not point both APIs at the same live store. Authentication and password hash compatibility are not interchangeable.

1. Create a separate Neon Free project per owner. Apply Alembic through revision 0006 from backend with a direct PostgreSQL URL using the postgresql+psycopg scheme. Keep migration credentials outside the app. Grant the app role schema usage, DML on the application tables, read-only access to alembic_version and usage on sequences. Use TLS with certificate verification.
2. In frontend use Node 24 and run `npm ci --ignore-scripts`, `npm test` and `npm run package:amplify`. The adapter packages dist and /api into .amplify. Keep VITE_API_BASE_URL blank. Set DATABASE_URL through Amplify secret input separately for each environment. Set STORE_NAME for the owner and STORE_ORIGIN to the exact HTTPS origin when a proxy changes Host. Never put credentials in VITE variables.
3. Bootstrap an empty store once with `node server/bootstrap.mjs`, supplying ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME and the runtime DATABASE_URL through local environment variables. Do not upload bootstrap credentials. Sign in and change the password in Settings.
4. Run the Node integration suite only on a disposable database with test credentials. It writes orders, creates customers and changes visibility settings. The separate Python suite drops the test schema. Never run either against a store with customer data.
5. Deploy the reviewed .amplify directory to preview and check direct links, API health, login, session, overview and logout. Use a separate database for changes or test writes. If preview shares the production database, every preview write affects the live store. Deploy manually after production approval. Pushing to GitHub alone does not deploy.
6. The free tiers can pause at quota. Before onboarding businesses, verify account recovery, privacy procedures, backup restoration, rate limits behind the hosting proxy, and load at the expected catalogue size. Product photos use HTTPS URLs. No payment processing, SMS verification or automated subscription billing is configured.

## Independent owner installations

Run `python3 prepare_store.py west-traders "West Traders" --port 8101` from a clean Git checkout. Pick a new slug and free port for every owner. Each ignored stores subdirectory has its own Compose project, database volume, password, session secret and Amplify app name. Use one local storefront at a time on port 5173 and separate browser profiles for local tests. Follow the README password hash and first super admin steps inside each copy. Local testing only. Keep generated directories private.

In AWS give each owner a separate HTTPS hostname, frontend deployment, API service and database with a dedicated database user. Scope its secrets and backups to that owner. Never add unrelated owners as admins of one installation. Configure STORE_NAME and add agencies within the owner dashboard. Run migrations against each database separately. Verify that signing in to store A grants no access to B.

Migration 0005 leaves historical and guest orders visible to admins but unlinked to customer logins. Only orders placed while authenticated enter My orders. Guest lookup requires the order reference and mobile number. Protect lookup logs from retaining customer details.

Super admins can enable customer totals under Settings. Product prices remain visible. Checkout shows an estimate based on cart prices. The server determines the final total at submission. Admin order details support a printable packing slip or priced order summary with an optional note. These are not tax invoices.

## Invoice editor

Set INVOICE_SHOP as a server secret in each environment. Supply a JSON object with strings for shop, address, gstin, phone, licence, email, jurisdiction, bank, account and ifsc. Do not include customer records or commit this file. Only authenticated admins can retrieve the profile.

Open an order and choose Edit invoice. Replace the suggested order-based invoice number with your own sequence if needed. Verify buyer information, HSN, pack units, tax-exclusive rates and tax treatment. GST defaults to a 5% split for this template. The discount applies once per line and free units do not increase the amount. Hamali is added after tax. Optional rounding is shown separately. The packing slip omits prices and banking information.

Save draft stores one editable copy per order and checks invoice numbers against other saved drafts. Print or save PDF uses current edits without saving them. Drafts do not update stock, order totals, customer history or reports. This workflow does not file taxes or create a statutory invoice register.
