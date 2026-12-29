import { vi } from "vitest";
import { jsonResponse } from "@/test/apiMock";
import type { CustomerOrderSummary } from "./types";

/**
 * In-memory customer API with the same rules as the server: CSRF on changes, one account per
 * mobile number, generic sign-in failures, and orders that are only visible to their owner.
 */
export const CUSTOMER_CSRF = "csrf-customer-test";
export const CUSTOMER_PASSWORD = "customer-pass-2026";

export const SHARMA_PROFILE = {
  customer_id: "c-1", shop_name: "Sharma General Stores", owner_name: "Ramesh Sharma", mobile: "9876543210",
  email: null, is_active: true, created_at: "2026-12-01T00:00:00Z", last_login_at: null, first_order_at: null, last_order_at: null,
};

export interface CustomerMockOptions {
  /** Start with Sharma General Stores already registered. */
  registered?: boolean;
  /** Start with this customer signed in (cookie present). */
  signedIn?: boolean;
  orders?: CustomerOrderSummary[];
}

export interface RecordedCall {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: unknown;
}

const LINES = [{ product_name: "Sunflower Oil", brand_name: "Kisan Gold", agency_name: "Kisan Oils", variant_name: "1 L pouch", sell_as: "Box", pack_contents: "12 × 1 L pouches", quantity: 2 }];

export function installCustomerMock(options: CustomerMockOptions = {}) {
  const calls: RecordedCall[] = [];
  let signedIn = options.signedIn ?? false;
  let password = CUSTOMER_PASSWORD;
  let profile = { ...SHARMA_PROFILE };
  let registered = options.registered ?? false;
  const orders: CustomerOrderSummary[] = options.orders ?? [];
  const otherCustomersOrderId = "order-of-someone-else";

  const csrfOk = (headers: Record<string, string>) => headers["X-CSRF-Token"] === CUSTOMER_CSRF;
  const session = () => jsonResponse({ profile, csrf_token: CUSTOMER_CSRF });

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = init?.method ?? "GET";
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const path = url.pathname;
    calls.push({ method, path, headers, body });

    if (path === "/api/catalog/config") {
      return jsonResponse({ store_name: "Test Mart", platform_name: "AgencyFlow", currency: "INR", whatsapp_number: "919876543210", password_reset_available: false });
    }
    if (path === "/api/catalog/categories") return jsonResponse({ detail: "not used" }, 404);

    if (method === "GET" && path === "/api/customer/session") {
      return signedIn ? session() : jsonResponse({ detail: "Please sign in to continue" }, 401);
    }
    if (method === "POST" && path === "/api/customer/register") {
      if (registered && body.mobile === profile.mobile) {
        return jsonResponse({ detail: "An account already exists for this mobile number. Sign in instead." }, 409);
      }
      registered = true;
      signedIn = true;
      profile = { ...profile, shop_name: body.shop_name, owner_name: body.owner_name, mobile: body.mobile, email: body.email };
      password = body.password;
      return jsonResponse({ profile, csrf_token: CUSTOMER_CSRF }, 201);
    }
    if (method === "POST" && path === "/api/customer/login") {
      const digits = String(body?.mobile ?? "").replace(/\D/g, "").slice(-10);
      if (!registered || digits !== profile.mobile || body?.password !== password) {
        return jsonResponse({ detail: "Mobile number or password is incorrect" }, 401);
      }
      signedIn = true;
      return session();
    }
    if (method === "POST" && path === "/api/customer/logout") {
      if (!csrfOk(headers)) return jsonResponse({ detail: "Security check failed. Refresh the page and try again." }, 403);
      signedIn = false;
      return jsonResponse({ logged_out: true });
    }
    if (method === "PATCH" && path === "/api/customer/profile") {
      if (!signedIn) return jsonResponse({ detail: "Please sign in to continue" }, 401);
      if (!csrfOk(headers)) return jsonResponse({ detail: "Security check failed. Refresh the page and try again." }, 403);
      profile = { ...profile, ...body, email: body.email || null };
      return jsonResponse(profile);
    }
    if (method === "POST" && path === "/api/customer/password") {
      if (!signedIn) return jsonResponse({ detail: "Please sign in to continue" }, 401);
      if (!csrfOk(headers)) return jsonResponse({ detail: "Security check failed. Refresh the page and try again." }, 403);
      if (body.current_password !== password) return jsonResponse({ detail: "Your current password is incorrect" }, 400);
      password = body.new_password;
      return jsonResponse({ ok: true, other_sessions_revoked: 0 });
    }
    if (method === "GET" && path === "/api/customer/orders") {
      if (!signedIn) return jsonResponse({ detail: "Please sign in to continue" }, 401);
      return jsonResponse({ items: orders, total: orders.length, limit: 20, offset: 0 });
    }
    const detailMatch = path.match(/^\/api\/customer\/orders\/([^/]+)$/);
    if (method === "GET" && detailMatch) {
      if (!signedIn) return jsonResponse({ detail: "Please sign in to continue" }, 401);
      if (detailMatch[1] !== orders[0]?.id) return jsonResponse({ detail: "Order not found" }, 404);
      return jsonResponse({ order_number: orders[0].order_number, status: orders[0].status, created_at: orders[0].created_at, shop_name: profile.shop_name, item_count: 1, total_units: 2, items: LINES });
    }
    if (method === "POST" && path === "/api/orders") {
      if (signedIn) {
        if (!csrfOk(headers)) return jsonResponse({ detail: "Security check failed. Refresh the page and try again." }, 403);
        if (body.mobile !== profile.mobile) return jsonResponse({ detail: "Signed-in customers must order with their registered mobile number" }, 403);
      }
      return jsonResponse({ order_number: "ORD-000777", status: "pending", created_at: "2026-12-27T10:00:00Z", shop_name: body.shop_name, item_count: 1, total_units: 2, items: LINES }, 201);
    }
    void otherCustomersOrderId;
    return jsonResponse({ detail: `not mocked: ${method} ${path}` }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls, fetchMock, state: () => ({ signedIn, registered, password, profile }) };
}

export const SAMPLE_ORDERS: CustomerOrderSummary[] = [
  { id: "order-1", order_number: "ORD-000777", status: "pending", created_at: "2026-12-26T10:00:00Z", item_count: 1, total_units: 2 },
];
