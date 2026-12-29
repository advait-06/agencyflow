# AgencyFlow release checklist

Use frontend/ as the Amplify Gen 3 app directory. The checked-in configuration builds the React app only. Keep automatic production deployments off while validating preview.

1. Run npm ci --ignore-scripts, npm test and npm run build from frontend on a Unix host with Node 24 or 26. Use a disposable PostgreSQL database whose name ends in _test for backend pytest. Tests drop its public schema.
2. Host FastAPI separately. Use a private PostgreSQL instance, encrypted connections, backups and a tested restore. Supply DATABASE_URL, SESSION_SECRET and ADMIN_PASSWORD_HASH through runtime secrets. Set COOKIE_SECURE=true and restrict CORS_ORIGINS to the exact HTTPS storefront origin. Keep secrets out of VITE_*.
3. Run Alembic once before traffic. The development Docker command runs migrations on every start. Override it for replicated workers. Create the first administrator following README.md. Do not seed demo records.
4. Leave VITE_API_BASE_URL blank. Provide a same-origin reverse proxy for /api/* before the SPA fallback. Preserve cookies, CSRF headers, methods, bodies and query strings. Disable caching for API responses. The static build alone does not supply this proxy.
5. In preview verify deep links, guest checkout, both sign-ins, logout, account isolation and order management. Check API errors return JSON. Verify throttling across workers, monitoring, backup recovery and rollback before promoting.

## Independent owner installations

Run `python3 prepare_store.py west-traders "West Traders" --port 8101` from a clean Git checkout. Pick a new slug and free port for every owner. Each ignored stores subdirectory has its own Compose project, database volume, password, session secret and Amplify app name. Use one local storefront at a time on port 5173 and separate browser profiles for local tests. Follow the README password hash and first super admin steps inside each copy. Local testing only. Keep generated directories private.

In AWS give each owner a separate HTTPS hostname, frontend deployment, API service and database with a dedicated database user. Scope its secrets and backups to that owner. Never add unrelated owners as admins of one installation. Configure STORE_NAME and add agencies within the owner dashboard. Run migrations against each database separately. Verify that signing in to store A grants no access to B.

Migration 0005 leaves historical and guest orders visible to admins but unlinked to customer logins. Only orders placed while authenticated enter My orders. Guest lookup requires the order reference and mobile number. Protect lookup logs from retaining customer details.

Super admins can enable customer totals under Settings. Product prices remain visible. Checkout shows an estimate based on cart prices. The server determines the final total at submission. Admin order details support a printable packing slip or priced order summary with an optional note. These are not tax invoices.
