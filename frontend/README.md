# Customer marketplace (React)

The storefront for retail shops. It is built with React, Vite, Tailwind CSS, shadcn-style
components, Lucide icons and React Router. It talks only to the public `/api/catalog` and
`/api/orders` endpoints.

## Requirements

- Node.js 20 or newer (tested with Node 22)
- The backend running on port 8000 (see the root README)

## Run it

    cd frontend
    cp .env.example .env.local     # optional; the defaults work with the local backend
    npm install
    npm run dev

Open http://localhost:5173. Requests to `/api` are forwarded to the backend.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm run typecheck` | TypeScript check |
| `npm test` | Unit, component and full customer-flow tests (no backend needed) |
| `npm run build` | Type check plus production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run test:live` | Customer flow against a running backend (see below) |

### Live tests

These create their own agencies and products through the admin API, so they work on any
database. Use a dedicated test database, not production:

    E2E_API_URL=http://localhost:8000 E2E_ADMIN_PASSWORD='your-admin-password' npm run test:live

## What the storefront does

- Home: search, agencies, categories, featured products, recently added, brands. All of it is loaded from the API.
- Agency storefront: the agency's brands, categories and products, with filters.
- Categories and subcategories, with URLs that can be bookmarked and shared.
- Search and filters (agency, brand, in stock, sort) are kept in the URL, so back and refresh work.
- Product page: every wholesale size, its pack contents, selling unit and individual price, plus a quantity for each.
- Cart: products from several agencies, grouped by agency. It is saved on the device.
- Checkout: shop name and mobile number. Pressing "Place order" again after a network error cannot create a duplicate.
- Confirmation: order number, what was ordered, and a WhatsApp share link if the store has a number set.

## Money rules

Customers see individual unit prices only. The storefront never shows a subtotal, grand total,
GST, payable amount or any combined value. The cart and checkout count items, units and agencies.
Tests fail if these words appear on the cart, checkout, confirmation or share pages.

## Project layout

    src/
      App.tsx                route table
      lib/                   API client, catalogue calls, cart state, formatting, store context
      components/ui/         button, card, badge, input, skeleton, alert (shadcn-style)
      components/layout/     header with search and categories, footer, mobile cart bar
      components/shop/       product card, browser with filters, variant row, stepper
      components/state/      loading, empty and error states
      pages/                 home, agency, category, products, product, cart, checkout, confirmation
      flows/                 full customer journey tests
      e2e/                   live backend tests (run with npm run test:live)
