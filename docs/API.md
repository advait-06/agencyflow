# AgencyFlow admin API (phases 1 to 3)

Base URL: `http://localhost:8000`. Interactive docs: `/docs` (Swagger UI) and `/openapi.json`.

## Conventions

- **Authentication.** Every `/api/admin/*` route needs `Authorization: Bearer <token>`,
  obtained from `POST /api/admin/login`. Missing or expired tokens return `401`.
- **Errors.** Errors return JSON `{"detail": "..."}`. Status codes:
  - `401` not logged in
  - `404` not found
  - `409` conflict (for example a duplicate variant name)
  - `422` validation or business rule failure
  - `429` too many failed logins
- **Money.** Prices are decimal strings with two places, for example `"1200.00"`. Send
  them as strings or numbers. Currency is INR.
- **Identifiers.** UUIDs. Price history rows use integer IDs.
- **Lists.** Product listing returns `{items, total, limit, offset}`.

## Authentication

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/api/admin/login` | `{"password": "..."}` | `{"token", "expires_at"}` |
| GET | `/api/admin/session` | none | `{"authenticated": true, "role": "admin"}` |

## Agencies (phase 2)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/agencies` | List, sorted by name |
| POST | `/api/admin/agencies` | Body: `name` (required), `description`, `logo_url`, `is_active`. Returns `201` |
| GET | `/api/admin/agencies/{id}` | |
| PATCH | `/api/admin/agencies/{id}` | Any of `name`, `description`, `logo_url`, `is_active`. Slug is fixed |

## Categories (phase 2)

Two levels only: a top-level category and its subcategories.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/categories` | Flat list. Build the tree from `parent_id` |
| POST | `/api/admin/categories` | Body: `name`, `parent_id` (optional), `sort_order`, `is_active` |
| GET | `/api/admin/categories/{id}` | |
| PATCH | `/api/admin/categories/{id}` | `parent_id: null` moves a subcategory to the top level |

## Brands (phase 3)

Brands belong to one agency. Slugs are unique per agency.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/brands?agency_id=&include_inactive=` | Filter by agency |
| POST | `/api/admin/brands` | Body: `agency_id`, `name` (required), `description`, `logo_url`, `is_active` |
| GET | `/api/admin/brands/{id}` | |
| PATCH | `/api/admin/brands/{id}` | Deactivate with `{"is_active": false}`. Slug is fixed |

## Products (phase 3)

Every product belongs to exactly one agency and one top-level category, with an optional
subcategory and brand. Products with the same name in different agencies are separate records.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/products` | Query: `agency_id`, `category_id`, `subcategory_id`, `brand_id`, `is_active`, `is_available`, `q` (name search), `limit` (1–200, default 50), `offset` |
| POST | `/api/admin/products` | Body: `agency_id`, `category_id`, `subcategory_id`, `brand_id`, `name`, `description`, `image_url`, `is_active`, `is_available`, `is_featured`. Returns `201` |
| GET | `/api/admin/products/{id}` | Includes all variants (inactive ones too) |
| PATCH | `/api/admin/products/{id}` | Only supplied fields change. Changing the category clears the subcategory. Changing the agency clears the brand. Send `null` to clear an optional field |
| POST | `/api/admin/products/{id}/deactivate` | Hides the product from customers. Nothing is deleted |
| POST | `/api/admin/products/{id}/activate` | Reverses deactivation |
| GET | `/api/admin/products/{id}/variants` | |
| POST | `/api/admin/products/{id}/variants` | Creates a variant. No limit on count. Returns `201` |

Product response fields: `id`, `agency_id`, `agency_name`, `category_id`, `category_name`,
`subcategory_id`, `subcategory_name`, `brand_id`, `brand_name`, `name`, `description`,
`image_url`, `is_active`, `is_available`, `is_featured`, `variant_count`, `created_at`, `updated_at`.

## Variants (phase 3)

Each variant has its own price, sell-as unit, pack contents, image and availability.

| Method | Path | Notes |
|---|---|---|
| POST | `/api/admin/products/{id}/variants` | Body: `name` (unique within the product), `sell_as` (e.g. `Box`, `Tin`), `pack_contents` (e.g. `12 × 1 L pouches`), `unit_price` (> 0, two decimals), `image_url`, `is_active`, `is_available`, `sort_order`, `allow_individual_units` (default `false`), `individual_unit_name`, `individual_unit_price` |
| PATCH | `/api/admin/variants/{id}` | Any of the fields above. A changed `unit_price` writes a price-history row |
| GET | `/api/admin/variants/{id}/price-history` | Admin only. Newest first. Fields: `id`, `variant_id`, `old_price`, `new_price`, `changed_by`, `changed_at` |

**Ordering rule.** Customers order in `sell_as` units (boxes, tins). Single pieces are
only orderable when `allow_individual_units` is `true`, and that setting also needs an
individual unit name and price. Enforcement at checkout arrives in phase 4.

## Images (phase 3)

| Method | Path | Notes |
|---|---|---|
| POST | `/api/admin/images/check` | Body: `{"url": "..."}`. Checks the image host is public, then fetches it. Returns `{"url", "valid", "reason", "content_type", "size_bytes"}`. Accepts JPEG, PNG, WebP and GIF up to 5 MB. Redirects are not followed |

Saving a product or variant only checks URL syntax (http or https, no spaces, no login
details, at most 500 characters). It does not contact the image host, so saves do not
depend on it. The admin screen should call `/images/check` to preview and confirm an image.

## Not exposed publicly

Price history and any admin-only financial data appear only under `/api/admin/`. A test
checks that no route outside that prefix mentions price, audit or history.

## Public catalogue (phase 4)

No login. Only visible data is returned: a product is visible when its product, agency and
category are active, its subcategory (if any) is active, and it has at least one active variant.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/catalog/config` | `{store_name, platform_name, currency, whatsapp_number}`. The store name comes from `STORE_NAME`. No secrets |
| GET | `/api/catalog/agencies` | Active agencies with `product_count` |
| GET | `/api/catalog/agencies/{slug}` | Agency storefront: brands and categories it sells. `404` if inactive or unknown |
| GET | `/api/catalog/categories` | Top-level categories with subcategories and visible product counts |
| GET | `/api/catalog/brands?agency_slug=` | Active brands with visible products |
| GET | `/api/catalog/products` | Query: `q`, `agency_slug`, `category_slug` (top-level or sub), `subcategory_slug`, `brand_id`, `featured`, `in_stock`, `sort` (`newest` or `name`), `limit` (1–60), `offset`. Returns `{items, total, limit, offset}` |
| GET | `/api/catalog/products/{id}` | Product detail with active variants and description |

Variant fields for customers: `id`, `name`, `sell_as`, `pack_contents`, `unit_price`
(individual price, decimal string), `image_url`, `is_available`. Piece-ordering settings
are never returned.

## Customer orders (phase 4)

| Method | Path | Notes |
|---|---|---|
| POST | `/api/orders` | Body: `shop_name`, `mobile`, `client_request_id` (unique per checkout attempt), `items: [{variant_id, quantity}]`. Quantity counts complete selling units (1–999). Returns `201` with the confirmation |
| GET | `/api/orders/lookup?order_number=&mobile=` | Both values must match, otherwise `404` |

Rules:
- Unknown fields, including any price or total, are rejected with `422`.
- Prices come from the database at the moment of ordering and are stored as snapshots.
- Repeating a request with the same `client_request_id` returns the existing order.
- Items that are inactive or unavailable are refused, and the error names them.
- A customer record is kept per mobile number. The shop name is updated to the latest submitted.
- The notification hook runs after the order commits. A failure is logged and never loses the order.
- Orders from one shop are limited to 60 submissions per 10 minutes per connection.

Confirmation responses contain order number, status, shop, item count, total units and
lines (product, brand, agency, variant, selling unit, pack contents, quantity). They contain
no money fields.

## Admin order management (phase 5)

All routes require `Authorization: Bearer <token>` from `POST /api/admin/login`.
Money appears on these routes only.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/overview` | Counts by status, orders placed today (business timezone), and active sales value (all orders except cancelled) |
| GET | `/api/admin/orders` | Query: `q` (order number, shop name or mobile digits), `status`, `agency_id`, `date_from`, `date_to` (inclusive, business timezone), `limit` (1–100), `offset`. Returns `{items, total, limit, offset}` with `internal_value` |
| GET | `/api/admin/orders/{id}` | Full order: items with unit price and line value, the status history, and `next_statuses` |
| PATCH | `/api/admin/orders/{id}/status` | Body: `{status, note?}`. Returns the updated order. `422` if the move is not allowed |

Status moves:

- pending → confirmed or cancelled
- confirmed → dispatched or cancelled
- dispatched → completed
- completed and cancelled are final

Each change is written to the history with the note and the time. The order row is locked during
the change, so two changes cannot overlap. A new order starts its history with "Order placed".

| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/customers` | One row per mobile number. Query: `q`, `limit`, `offset`. Counts and totals exclude cancelled orders; cancelled orders are counted separately |
| GET | `/api/admin/customers/{id}` | Customer, every order (cancelled included), and cumulative purchases by agency, product and size, excluding cancelled orders |
| GET | `/api/admin/notifications` | Alerts, newest first, with `unread_count`. Query: `unread_only`, `limit` |
| POST | `/api/admin/notifications/{id}/read` | Marks one alert as read |
| POST | `/api/admin/notifications/read-all` | Returns `{marked}` |

Alerts are created by the in-app notifier after each order commits. A failing channel is logged and
does not affect the order or the other channels.
