import { expect, vi } from "vitest";
import type { CatalogProductDetail, CatalogVariant, OrderConfirmation, OrderSubmitRequest } from "@/lib/types";

/**
 * In-memory stand-in for the FastAPI catalogue and order endpoints.
 * Two agencies deliberately sell products with the same name, so tests prove they stay separate.
 * Agency names are not special: the app must work with whatever the API returns.
 */

export const STORE = {
  store_name: "Test Mart",
  platform_name: "AgencyFlow",
  currency: "INR",
  whatsapp_number: "919876543210",
};

const kisan = { id: "ag-1", slug: "kisan-oils", name: "Kisan Oils", logo_url: null };
const saffola = { id: "ag-2", slug: "saffola-house", name: "Saffola House", logo_url: null };

const edible = { id: "c-1", slug: "edible-oils", name: "Edible Oils" };
const sunflower = { id: "c-2", slug: "sunflower-oil", name: "Sunflower Oil" };

function variant(id: string, name: string, sellAs: string, pack: string, price: string): CatalogVariant {
  return { id, name, sell_as: sellAs, pack_contents: pack, unit_price: price, image_url: null, is_available: true };
}

const created = "2026-12-20T09:00:00Z";

export const PRODUCTS: CatalogProductDetail[] = [
  {
    id: "p-1",
    name: "Sunflower Oil",
    image_url: null,
    is_available: true,
    is_featured: true,
    created_at: created,
    agency: kisan,
    brand: { id: "b-1", name: "Kisan Gold" },
    category: edible,
    subcategory: sunflower,
    description: "Cold-pressed sunflower oil.",
    variants: [
      variant("v-1", "1 L pouch", "Box", "12 × 1 L pouches", "1200.00"),
      variant("v-2", "5 L jar", "Box", "4 × 5 L jars", "2100.00"),
    ],
  },
  {
    id: "p-2",
    name: "Sunflower Oil",
    image_url: null,
    is_available: true,
    is_featured: false,
    created_at: created,
    agency: saffola,
    brand: null,
    category: edible,
    subcategory: sunflower,
    description: null,
    variants: [variant("v-3", "1 L bottle", "Box", "12 × 1 L bottles", "1350.00")],
  },
];

const AGENCIES = [kisan, saffola];

const VARIANT_INDEX = new Map<string, { product: CatalogProductDetail; variant: CatalogVariant }>();
for (const product of PRODUCTS) {
  for (const v of product.variants) VARIANT_INDEX.set(v.id, { product, variant: v });
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function summaryOf(product: CatalogProductDetail) {
  const { description: _description, ...summary } = product;
  return summary;
}

function categoriesTree() {
  return [{ ...edible, product_count: PRODUCTS.length, subcategories: [{ ...sunflower, product_count: PRODUCTS.length }] }];
}

function queryProducts(params: URLSearchParams) {
  let items = PRODUCTS.map(summaryOf);
  const text = params.get("q")?.toLowerCase();
  if (text) {
    items = items.filter((p) => p.name.toLowerCase().includes(text) || p.brand?.name.toLowerCase().includes(text));
  }
  const agency = params.get("agency_slug");
  if (agency) items = items.filter((p) => p.agency.slug === agency);
  const category = params.get("category_slug");
  if (category) items = items.filter((p) => p.category.slug === category || p.subcategory?.slug === category);
  const subcategory = params.get("subcategory_slug");
  if (subcategory) items = items.filter((p) => p.subcategory?.slug === subcategory);
  const brand = params.get("brand_id");
  if (brand) items = items.filter((p) => p.brand?.id === brand);
  if (params.get("featured") === "true") items = items.filter((p) => p.is_featured);
  if (params.get("in_stock") === "true") items = items.filter((p) => p.is_available);
  if (params.get("sort") === "name") items = [...items].sort((a, b) => a.name.localeCompare(b.name));
  const limit = Number(params.get("limit") ?? 24);
  const offset = Number(params.get("offset") ?? 0);
  return { items: items.slice(offset, offset + limit), total: items.length, limit, offset };
}

export function confirmationFor(body: OrderSubmitRequest): OrderConfirmation {
  const lines = body.items.map((item) => {
    const entry = VARIANT_INDEX.get(item.variant_id);
    if (!entry) throw new Error(`unknown variant ${item.variant_id}`);
    return {
      product_name: entry.product.name,
      brand_name: entry.product.brand?.name ?? null,
      agency_name: entry.product.agency.name,
      variant_name: entry.variant.name,
      sell_as: entry.variant.sell_as,
      pack_contents: entry.variant.pack_contents,
      quantity: item.quantity,
    };
  });
  return {
    order_number: "ORD-000123",
    status: "pending",
    created_at: "2026-12-26T10:30:00Z",
    shop_name: body.shop_name,
    item_count: lines.length,
    total_units: lines.reduce((sum, line) => sum + line.quantity, 0),
    items: lines,
  };
}

export interface ApiMockOptions {
  /** Replaces the default order response, e.g. to simulate a 422 or a server error. */
  onOrder?: (body: OrderSubmitRequest) => Response;
  /** Number of initial agency-list requests that fail with HTTP 500. */
  agencyFailures?: number;productFailures?:number;
}

export interface ApiCall {
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
}

/** Replaces global fetch with the in-memory API. Returns the recorded calls. */
export function installApiMock(options: ApiMockOptions = {}) {
  const calls: ApiCall[] = [];
  let productFailures=options.productFailures??0;let agencyFailures = options.agencyFailures ?? 0;

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path: url.pathname, query: Object.fromEntries(url.searchParams), body });

    const path = url.pathname;
    if (method === "GET" && path === "/api/catalog/config") return jsonResponse(STORE);
    if (method === "GET" && path === "/api/catalog/categories") return jsonResponse(categoriesTree());
    if (method === "GET" && path === "/api/catalog/agencies") {
      if (agencyFailures > 0) {
        agencyFailures -= 1;
        return jsonResponse({ detail: "Internal error" }, 500);
      }
      return jsonResponse(
        AGENCIES.map((a) => ({
          ...a,
          description: `${a.name} wholesale`,
          product_count: PRODUCTS.filter((p) => p.agency.id === a.id).length,
        })),
      );
    }
    const agencyMatch = path.match(/^\/api\/catalog\/agencies\/([^/]+)$/);
    if (method === "GET" && agencyMatch) {
      const agency = AGENCIES.find((a) => a.slug === agencyMatch[1]);
      if (!agency) return jsonResponse({ detail: "Agency not found" }, 404);
      const products = PRODUCTS.filter((p) => p.agency.id === agency.id);
      return jsonResponse({
        ...agency,
        description: `${agency.name} wholesale`,
        product_count: products.length,
        brands: products.filter((p) => p.brand).map((p) => ({
          id: p.brand!.id, agency_id: agency.id, agency_slug: agency.slug, agency_name: agency.name,
          name: p.brand!.name, logo_url: null, product_count: 1,
        })),
        categories: products.length ? categoriesTree() : [],
      });
    }
    if (method === "GET" && path === "/api/catalog/brands") {
      const agency = url.searchParams.get("agency_slug");
      return jsonResponse(
        PRODUCTS.filter((p) => p.brand && (!agency || p.agency.slug === agency)).map((p) => ({
          id: p.brand!.id, agency_id: p.agency.id, agency_slug: p.agency.slug, agency_name: p.agency.name,
          name: p.brand!.name, logo_url: null, product_count: 1,
        })),
      );
    }
    if (method === "GET" && path === "/api/catalog/products") return productFailures-->0?jsonResponse({},503):jsonResponse(queryProducts(url.searchParams));
    const productMatch = path.match(/^\/api\/catalog\/products\/([^/]+)$/);
    if (method === "GET" && productMatch) {
      const product = PRODUCTS.find((p) => p.id === productMatch[1]);
      return product ? jsonResponse(product) : jsonResponse({ detail: "Product not found" }, 404);
    }
    if (method === "POST" && path === "/api/orders") {
      return options.onOrder ? options.onOrder(body) : jsonResponse(confirmationFor(body), 201);
    }
    if (method === "GET" && path === "/api/orders/lookup") {
      return jsonResponse({ ...confirmationFor({ shop_name: "Lookup Shop", mobile: "9876543210", client_request_id: "lookup", items: [{ variant_id: "v-1", quantity: 2 }] }), order_number: url.searchParams.get("order_number") ?? "ORD-000123" });
    }
    return jsonResponse({ detail: `not mocked: ${method} ${path}` }, 404);
  });

  vi.stubGlobal("fetch", fetchMock);
  return { calls, fetchMock };
}

const MONEY_TEXT = /\b(sub-?total|grand total|order total|total amount|total value|gst|payable|order value|total)\b/i;

/** Fails if any money total or aggregate appears on the page. Unit prices are allowed. */
export function expectNoMoneyTotals(text = document.body.textContent ?? "") {
  expect(text).not.toMatch(MONEY_TEXT);
}
