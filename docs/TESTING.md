# Testing report

Results from the final pass on the complete project, run against PostgreSQL 16 and the
live API.

| Suite | Command | Result |
|---|---|---|
| Backend (all phases) | `cd backend && pytest` | 155 passed |
| Frontend unit, component, flow and admin tests | `cd frontend && npm test` | 75 passed |
| Frontend type check | `npm run typecheck` | passed |
| Frontend production build | `npm run build` | passed |
| Live API, customer and admin flows | `npm run test:live` (backend running) | 18 passed |

The backend count includes the Docker Compose layout tests, which run the real Compose binary
when it is installed.

## Acceptance checklist

The original 22-point checklist, with the tests that cover each point.

| # | Requirement | Covered by | Status |
|---|---|---|---|
| 1 | Admin can log in | `test_correct_password_returns_token_with_expiry`; admin flow "signs in" | Passed |
| 2 | Incorrect password is rejected | `test_wrong_password_is_rejected`; admin flow "rejects a wrong password" | Passed |
| 3 | Admin can create a product | `test_product_creation_records_agency_category_and_brand` | Passed |
| 4 | Admin can create multiple variants | `test_one_product_can_hold_many_variants` | Passed |
| 5 | Admin can edit variant prices | `test_variant_edit_and_availability_controls`, `test_price_history_records_old_new_price_and_timestamp` | Passed |
| 6 | Admin can deactivate variants | `test_products_without_active_variants_or_inactive_parents_are_hidden` | Passed |
| 7 | Product images display | `ProductImage` fallback behaviour; `test_good_image_url_is_saved_on_product_and_variant`; image check tests | Passed |
| 8 | Customer page displays categories | `test_categories` endpoint tests; home and category page flow | Passed |
| 9 | Clicking a product displays its variants | Customer flow test (product page lists each size) | Passed |
| 10 | Individual variant prices display | `ProductCard` and `VariantRow` tests; live catalogue test | Passed |
| 11 | Wholesale quantity logic works | Quantity range tests; order lines in selling units; quantities are never piece counts | Passed |
| 12 | Customers can submit orders | `test_multi_agency_order_is_accepted_and_returns_no_money`; customer flow; live order test | Passed |
| 13 | Orders are stored | Orders are stored in PostgreSQL, not Google Sheets (see "Design changes") | Passed (changed design) |
| 14 | Repeat customer orders are grouped | `test_one_customer_per_mobile_with_active_and_cancelled_counts` | Passed |
| 15 | Individual order history stays separate | `test_repeated_submission_with_same_request_id_creates_one_order`; one order per checkout | Passed |
| 16 | Cumulative quantities are correct | `test_cumulative_purchases_add_up_across_orders_and_exclude_cancelled` | Passed |
| 17 | Admin can update order status | `test_status_moves_follow_the_rules_and_each_change_is_recorded`; admin flow "confirms an order" | Passed |
| 18 | Customer cannot access admin methods | `test_every_admin_order_route_requires_login`; `test_every_phase3_route_requires_admin_login` | Passed |
| 19 | Customer cannot see aggregate totals | `expectNoMoneyTotals` on cart, checkout and confirmation; no-money key checks | Passed |
| 20 | Public API responses do not leak aggregates | `test_money_fields_never_appear_on_public_responses`; live "admin figures are never returned" | Passed |
| 21 | Price changes affect new orders only | `test_price_changes_do_not_alter_existing_order_snapshots`; `test_server_prices_order_lines_and_ignores_stale_clients` | Passed |
| 22 | Concurrent submissions do not corrupt data | Idempotency on the client request ID; the integrity-retry path; the order-status row lock | **Partly verified**: no load test with simultaneous requests |

## Design changes from the original brief

- **Storage:** orders, products and customers are stored in PostgreSQL, not Google Sheets, as
  agreed for the AgencyFlow stack. Item 13 is therefore covered by database rows.
- **WhatsApp:** the initial version works without WhatsApp. Sharing uses click-to-chat links, and
  alerts go through a notifier interface.
- **Customer totals:** computed from stored order items on each request, not kept in a separate
  summary table, so they cannot drift.

## Known gaps

- **Concurrency (item 22):** the code handles duplicate requests and the race between two
  customers with the same mobile number, but nothing tests many simultaneous requests. Run a
  load test before going live.
- **Session revocation:** logout only discards the token on the client. The plan is in
  `docs/SESSION_REVOCATION_PLAN.md`.
- **Admin token storage:** the admin token is kept in session storage, which scripts on the page
  can read. Move it to an HTTP-only cookie before production.
- **Visual layout:** no browser was available in the test environment. Layouts were checked only
  through component tests. Check the storefront and admin pages on a phone and a laptop.
- **Google Sheets sync:** not part of this build. Nothing writes to a spreadsheet.

## Reproducing the results

1. Start PostgreSQL and create databases `agencyflow` and `agencyflow_test`.
2. `cd backend && pip install -r requirements-dev.txt && pytest`
3. `cd frontend && npm install && npm test && npm run typecheck && npm run build`
4. Start the backend with `docker compose up --build`, then run
   `E2E_API_URL=http://localhost:8000 E2E_ADMIN_PASSWORD='...' npm run test:live` in `frontend/`.

---

## Phase 7 results (accounts, administration, operations)

| Suite | Result |
|---|---|
| Backend, all phases (`pytest`) | **243 passed** |
| Frontend, all phases (`npm test`) | **116 passed** |
| Frontend type check | passed |
| Frontend production build | passed (admin dashboard in its own lazy chunk) |
| Live API, customer and administrator flows (`npm run test:live`) | **19 passed** against a freshly started API |
| Backup and restore drill | passed: a dump restored with identical row counts; a backup from the previous schema revision migrated forward |

### New coverage

- **Administrator security** (`test_phase7_admin_auth.py`): Argon2id storage and no hash in any response;
  bootstrap refuses a second super admin and rejects weak or mismatched passwords; the cookie is
  HttpOnly, SameSite=Strict, and Secure when configured; generic failure messages; tampered and unknown
  cookies rejected; only a hash of the token is stored; CSRF required on every change; logout,
  revoke-all, password change and expiry end sessions; five failures lock the account; roles are
  enforced on every administrator route; a super admin cannot demote or disable themselves; the last
  active super admin is protected; temporary passwords revoke sessions.
- **Customer security** (`test_phase7_customer_auth.py`): registration links to an existing guest
  customer without a duplicate; mobile numbers normalised; duplicate mobile and email rejected;
  passwords hashed and never returned; sign-in lockout; disabled accounts refused, with sessions ended;
  profile and password changes; ownership checks (an order id from another customer returns 404);
  signed-in ordering limited to the account's mobile number and requires CSRF; no money fields in
  customer responses; customers and administrators cannot use each other's routes.
- **Catalogue management** (`test_phase7_catalogue.py`, `test_phase7_variant_list.py`): search and
  status filters; descriptions; guarded deletion; one product with many sizes; price changes audited
  with old and new price; order snapshots unchanged after a price change; sizes with order history
  cannot be deleted; price validation; the all-variants list; the account block on customer detail;
  database status for super admins only, with no credentials shown; the purge removes only sessions
  that ended long ago.
- **Migration** (`test_phase7_migration.py`): real legacy data survives upgrade, downgrade and
  re-upgrade, with values unchanged.
- **Security headers and checks** (`test_phase7_security.py`): headers on every response, HSTS only when
  cookies are Secure, production warnings from the configuration check.
- **Frontend** (`src/admin/management.test.tsx`, `src/customer/customer.test.tsx`): sidebar by role;
  refusal pages for admins; agency, brand and category dialogs with validation and confirmed deletion;
  product and size flows, including zero-price refusal and price history; administrator accounts for
  super admins only; database page; password change and sign-out-everywhere; nothing written to browser
  storage on sign-in; customer registration, sign-in, profile, password, own orders and checkout.

### Defects found and fixed in this phase

- A dialog took focus back on every render, so typing stopped after one character. Fixed: focus is set
  once, when the dialog opens.
- The settings confirmation used one flag for both "open" and "busy", so its button read "Working…"
  before anything had started. Fixed with separate state.
- Two administrator tests and one customer test queried too broadly, or assumed the wrong page state.
  Corrected to target the element under test.
- Invalid input for administrator accounts raised a server error. It now returns a clear 422.
- A customer's wrong current password returned 422 while the administrator's returned 400. Both now return 400.
- The Phase 3 public-route check could pass without checking anything (noted in the phase 6 report and
  already corrected then).

## Requirements not yet met, stated honestly

- **Password reset** is not implemented. No delivery provider is configured. The product says so.
- **Browser end-to-end tests** were not run. No browser can be installed in the build environment. The
  storefront and dashboard pages are tested with jsdom and the live API, not in a real browser.
- **Concurrency** under simultaneous load is still not load-tested (see the phase 6 gaps).
- **Login throttles** live in process memory. Run one API process, or move them to a shared store.
- **Administrator tokens** are not stored in the browser, but the CSRF value is held in memory, so a full
  page reload asks the server again.
