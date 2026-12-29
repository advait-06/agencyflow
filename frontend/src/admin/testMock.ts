import { vi, expect } from "vitest";
import { jsonResponse } from "@/test/apiMock";
import type { AdminCustomerDetail, AdminCustomerSummary, AdminNotification, AdminOrderDetail, OrderStatus } from "./types";

/**
 * In-memory admin API. It follows the backend's rules: the same status moves are
 * allowed, a final state cannot change, and customer totals exclude cancelled orders.
 */

export const ADMIN_EMAIL = "owner@test.example";
export const ADMIN_PASSWORD = "admin-pass";
/** The per-session CSRF value the server would return. It is not a credential. */
export const ADMIN_CSRF = "csrf-admin-test";
const ADMIN_USER = {
  id: "admin-1", email: ADMIN_EMAIL, display_name: "Test Owner", role: "super_admin",
  is_active: true, last_login_at: null, created_at: "2026-01-01T00:00:00Z",
};
/** Whether the mock browser holds a valid session cookie. Set by signing in or signedInAdmin(). */
let mockSignedIn = false;

const MOVES: Record<OrderStatus, OrderStatus[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["dispatched", "cancelled"],
  dispatched: ["completed"],
  completed: [],
  cancelled: [],
};

function seedOrders(): AdminOrderDetail[] {
  const line = (id: string, agencyId: string, agency: string, variantId: string, variant: string, sell: string, pack: string, price: string, qty: number) => ({
    id, agency_id: agencyId, agency_name: agency, product_id: `p-${agencyId}`, product_name: "Sunflower Oil",
    brand_name: agencyId === "ag-1" ? "Kisan Gold" : null,
    variant_id: variantId, variant_name: variant, sell_as: sell, pack_contents: pack, unit_price: price, quantity: qty,
    line_amount: (Number(price) * qty).toFixed(2),
  });
  return [
    {
      id: "o-1", order_number: "ORD-000101", shop_name: "Sharma General Stores", mobile: "9876543210", status: "pending",
      item_count: 2, total_units: 3, internal_value: "3750.00", created_at: new Date().toISOString(), customer_id: "9876543210",
      items: [
        line("l-1", "ag-1", "Kisan Oils", "v-1", "1 L pouch", "Box", "12 × 1 L pouches", "1200.00", 2),
        line("l-2", "ag-2", "Saffola House", "v-3", "1 L bottle", "Box", "12 × 1 L bottles", "1350.00", 1),
      ],
      events: [{ id: 1, from_status: null, to_status: "pending", note: "Order placed", changed_by: "customer", changed_at: new Date().toISOString() }],
      next_statuses: ["cancelled", "confirmed"],
    },
    {
      id: "o-2", order_number: "ORD-000102", shop_name: "Gupta Traders", mobile: "9123456789", status: "confirmed",
      item_count: 1, total_units: 5, internal_value: "10500.00", created_at: "2026-12-20T08:00:00Z", customer_id: "9123456789",
      items: [line("l-3", "ag-1", "Kisan Oils", "v-2", "5 L jar", "Box", "4 × 5 L jars", "2100.00", 5)],
      events: [
        { id: 2, from_status: null, to_status: "pending", note: "Order placed", changed_by: "customer", changed_at: "2026-12-20T08:00:00Z" },
        { id: 3, from_status: "pending", to_status: "confirmed", note: "Phoned the shop", changed_by: "admin", changed_at: "2026-12-20T09:00:00Z" },
      ],
      next_statuses: ["cancelled", "dispatched"],
    },
    {
      id: "o-3", order_number: "ORD-000103", shop_name: "Sharma General Stores", mobile: "9876543210", status: "cancelled",
      item_count: 1, total_units: 4, internal_value: "4800.00", created_at: "2026-12-18T08:00:00Z", customer_id: "9876543210",
      items: [line("l-4", "ag-1", "Kisan Oils", "v-1", "1 L pouch", "Box", "12 × 1 L pouches", "1200.00", 4)],
      events: [
        { id: 4, from_status: null, to_status: "pending", note: "Order placed", changed_by: "customer", changed_at: "2026-12-18T08:00:00Z" },
        { id: 5, from_status: "pending", to_status: "cancelled", note: "Shop closed", changed_by: "admin", changed_at: "2026-12-18T10:00:00Z" },
      ],
      next_statuses: [],
    },
  ];
}

export interface AdminMockOptions {
  /** Makes every authenticated call return 401, as if the session had ended. */
  sessionEnded?: boolean;
  /** Replaces the error for the next status change (e.g. when the order changed elsewhere). */
  statusError?: string;
  /** Initial alerts. */
  notifications?: AdminNotification[];
  /** Number of initial report requests that fail with HTTP 500. */
  reportsFailures?: number;
}

export interface AdminCall {
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
}

export function installAdminMock(options: AdminMockOptions = {}) {
  mockSignedIn = false;
  const orders = seedOrders();
  const notifications: AdminNotification[] = options.notifications ?? [
    { id: "n-1", kind: "new_order", title: "New order ORD-000101", body: "Sharma General Stores · 2 items · 3 units", order_id: "o-1", created_at: new Date().toISOString(), read_at: null },
    { id: "n-2", kind: "new_order", title: "New order ORD-000102", body: "Gupta Traders · 1 item · 5 units", order_id: "o-2", created_at: "2026-12-20T08:00:00Z", read_at: "2026-12-20T08:05:00Z" },
  ];
  const calls: AdminCall[] = [];
  let pendingStatusError = options.statusError;
  let reportsFailures = options.reportsFailures ?? 0;

  function reportFor(name: string, params: URLSearchParams) {
    const from = params.get("date_from") ?? "0000-01-01";
    const to = params.get("date_to") ?? "9999-12-31";
    const inRange = orders.filter((o) => o.created_at.slice(0, 10) >= from && o.created_at.slice(0, 10) <= to);
    const active = inRange.filter((o) => o.status !== "cancelled");
    const sumValue = (list: AdminOrderDetail[]) => list.reduce((s, o) => s + Number(o.internal_value), 0);
    const units = (list: AdminOrderDetail[]) => list.reduce((s, o) => s + o.total_units, 0);

    if (name === "summary") {
      const byMobile = new Map<string, number>();
      for (const o of active) byMobile.set(o.mobile, (byMobile.get(o.mobile) ?? 0) + 1);
      const repeat = [...byMobile.values()].filter((n) => n >= 2).length;
      const count = (status: OrderStatus) => inRange.filter((o) => o.status === status).length;
      return {
        date_from: from, date_to: to, timezone: "Asia/Kolkata",
        internal_order_value: sumValue(active).toFixed(2), active_orders: active.length, wholesale_units: units(active),
        average_order_value: active.length ? (sumValue(active) / active.length).toFixed(2) : "0.00",
        pending: count("pending"), confirmed: count("confirmed"), dispatched: count("dispatched"),
        completed: count("completed"), cancelled: count("cancelled"),
        ordering_customers: byMobile.size, repeat_customers: repeat,
        repeat_rate_percent: byMobile.size ? Math.round((repeat * 1000) / byMobile.size) / 10 : 0,
      };
    }
    if (name === "sales-by-day") {
      const days = [];
      for (let d = new Date(`${from}T00:00:00Z`); d.toISOString().slice(0, 10) <= to; d = new Date(d.getTime() + 86400000)) {
        const day = d.toISOString().slice(0, 10);
        const list = active.filter((o) => o.created_at.slice(0, 10) === day);
        days.push({ date: day, order_count: list.length, units: units(list), value: sumValue(list).toFixed(2) });
      }
      return { date_from: from, date_to: to, days };
    }
    if (name === "top-items") {
      const by = params.get("by") ?? "product";
      const groups = new Map<string, { agency_name: string; product_name: string; brand_name: string | null; variant_name: string; sell_as: string; pack_contents: string; units: number; orders: Set<string>; value: number }>();
      for (const o of active) {
        for (const item of o.items) {
          const key = by === "variant" ? item.variant_id : `${item.agency_id}-${item.product_id}`;
          const g = groups.get(key) ?? { agency_name: item.agency_name, product_name: item.product_name, brand_name: item.brand_name, variant_name: item.variant_name, sell_as: item.sell_as, pack_contents: item.pack_contents, units: 0, orders: new Set<string>(), value: 0 };
          g.units += item.quantity; g.value += Number(item.line_amount); g.orders.add(o.id);
          groups.set(key, g);
        }
      }
      const items = [...groups.values()].sort((a, b) => b.units - a.units).map((g) => ({
        agency_name: g.agency_name, product_name: g.product_name, brand_name: g.brand_name,
        variant_name: by === "variant" ? g.variant_name : null, sell_as: by === "variant" ? g.sell_as : null,
        pack_contents: by === "variant" ? g.pack_contents : null, units: g.units, order_count: g.orders.size, value: g.value.toFixed(2),
      }));
      return { by, items };
    }
    if (name === "agencies") {
      const groups = new Map<string, { agency_id: string; agency_name: string; orders: Set<string>; units: number; value: number }>();
      for (const o of active) {
        for (const item of o.items) {
          const g = groups.get(item.agency_id) ?? { agency_id: item.agency_id, agency_name: item.agency_name, orders: new Set<string>(), units: 0, value: 0 };
          g.orders.add(o.id); g.units += item.quantity; g.value += Number(item.line_amount);
          groups.set(item.agency_id, g);
        }
      }
      const total = [...groups.values()].reduce((s, g) => s + g.value, 0);
      return {
        total_value: total.toFixed(2),
        agencies: [...groups.values()].sort((a, b) => b.value - a.value).map((g) => ({
          agency_id: g.agency_id, agency_name: g.agency_name, order_count: g.orders.size, units: g.units,
          value: g.value.toFixed(2), share_percent: total ? Math.round((g.value * 1000) / total) / 10 : 0,
        })),
      };
    }
    if (name === "customers") {
      const groups = new Map<string, AdminOrderDetail[]>();
      for (const o of active) groups.set(o.mobile, [...(groups.get(o.mobile) ?? []), o]);
      return {
        customers: [...groups.entries()].map(([mobile, list]) => ({
          customer_id: mobile, shop_name: list[0].shop_name, mobile, order_count: list.length,
          units: units(list), value: sumValue(list).toFixed(2), average_days_between_orders: list.length > 1 ? 10 : null,
          first_order_at: list.map((o) => o.created_at).sort()[0], last_order_at: list.map((o) => o.created_at).sort().at(-1)!,
        })).sort((a, b) => b.order_count - a.order_count),
      };
    }
    return { detail: `unknown report ${name}` };
  }

  const countsOf = (status: OrderStatus) => orders.filter((o) => o.status === status).length;
  const activeValue = () => orders.filter((o) => o.status !== "cancelled").reduce((sum, o) => sum + Number(o.internal_value), 0);

  function customerSummaries(): (AdminCustomerSummary & { purchases: AdminCustomerDetail["purchases"]; orders: AdminOrderDetail[] })[] {
    const byMobile = new Map<string, AdminOrderDetail[]>();
    for (const order of orders) byMobile.set(order.mobile, [...(byMobile.get(order.mobile) ?? []), order]);
    return [...byMobile.entries()].map(([mobile, list]) => {
      const active = list.filter((o) => o.status !== "cancelled");
      const purchases = new Map<string, AdminCustomerDetail["purchases"][number]>();
      for (const order of active) {
        for (const item of order.items) {
          const key = item.variant_id;
          const existing = purchases.get(key);
          purchases.set(key, {
            agency_id: item.agency_id, agency_name: item.agency_name, product_id: item.product_id,
            product_name: item.product_name, brand_name: item.brand_name, variant_id: item.variant_id,
            variant_name: item.variant_name, sell_as: item.sell_as, pack_contents: item.pack_contents,
            total_quantity: (existing?.total_quantity ?? 0) + item.quantity,
            order_count: (existing?.order_count ?? 0) + 1,
            last_ordered_at: order.created_at,
          });
        }
      }
      return {
        id: mobile,
        shop_name: list[0].shop_name,
        mobile,
        active_order_count: active.length,
        cancelled_count: list.length - active.length,
        active_units: active.reduce((s, o) => s + o.total_units, 0),
        active_value: active.reduce((s, o) => s + Number(o.internal_value), 0).toFixed(2),
        first_order_at: list.map((o) => o.created_at).sort()[0] ?? null,
        last_order_at: list.map((o) => o.created_at).sort().at(-1) ?? null,
        purchases: [...purchases.values()],
        orders: list,
      };
    });
  }

  function detailOf(order: AdminOrderDetail) {
    const { ...rest } = order;
    return rest;
  }

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const path = url.pathname;
    calls.push({ method, path, query: Object.fromEntries(url.searchParams), body });

    if (path === "/api/catalog/agencies") {
      return jsonResponse([{ id: "ag-1", slug: "kisan-oils", name: "Kisan Oils", description: null, logo_url: null, product_count: 1 }]);
    }
    if (path === "/api/catalog/config" || path === "/api/catalog/categories") return jsonResponse({ detail: "not used" }, 404);

    if (method === "POST" && path === "/api/admin/login") {
      if (body?.email !== ADMIN_EMAIL || body?.password !== ADMIN_PASSWORD) {
        return jsonResponse({ detail: "Email or password is incorrect" }, 401);
      }
      mockSignedIn = true;
      return jsonResponse({ user: ADMIN_USER, csrf_token: ADMIN_CSRF, expires_at: "2099-01-01T00:00:00Z" });
    }
    if (method === "POST" && path === "/api/admin/logout") {
      mockSignedIn = false;
      return jsonResponse({ logged_out: true });
    }
    if (method === "GET" && path === "/api/admin/session") {
      if (!mockSignedIn) return jsonResponse({ detail: "Admin login required" }, 401);
      return jsonResponse({ authenticated: true, role: "super_admin", user: ADMIN_USER, csrf_token: ADMIN_CSRF });
    }

    if (!path.startsWith("/api/admin/")) return jsonResponse({ detail: "not mocked" }, 404);
    // Data calls need the session cookie. `sessionEnded` simulates a session that expires while in use.
    if (!mockSignedIn || options.sessionEnded) return jsonResponse({ detail: "Admin login required" }, 401);
    const sent = (init?.headers ?? {}) as Record<string, string>;
    if (method !== "GET" && sent["X-CSRF-Token"] !== ADMIN_CSRF) {
      return jsonResponse({ detail: "Security check failed. Refresh the page and try again." }, 403);
    }

    if (path.startsWith("/api/admin/invoice/")) return jsonResponse({ shop: {shop: "Test Merchant", address:"Example Street"}, draft: null });
    if (method === "GET" && path === "/api/admin/overview") {
      return jsonResponse({
        timezone: "Asia/Kolkata", total_orders: orders.length, orders_today: 1,
        pending: countsOf("pending"), confirmed: countsOf("confirmed"), dispatched: countsOf("dispatched"),
        completed: countsOf("completed"), cancelled: countsOf("cancelled"),
        active_sales_value: activeValue().toFixed(2),
        active_sales_note: "Internal value of all orders except cancelled ones. Visible to the administrator only.",
      });
    }

    if (method === "GET" && path === "/api/admin/orders") {
      let list = [...orders];
      const status = url.searchParams.get("status");
      if (status) list = list.filter((o) => o.status === status);
      const q = url.searchParams.get("q")?.toLowerCase();
      if (q) list = list.filter((o) => o.order_number.toLowerCase().includes(q) || o.shop_name.toLowerCase().includes(q) || o.mobile.includes(q));
      const limit = Number(url.searchParams.get("limit") ?? 25);
      const offset = Number(url.searchParams.get("offset") ?? 0);
      return jsonResponse({
        items: list.slice(offset, offset + limit).map(({ items: _i, events: _e, next_statuses: _n, customer_id: _c, ...summary }) => summary),
        total: list.length, limit, offset,
      });
    }

    const orderMatch = path.match(/^\/api\/admin\/orders\/([^/]+)(\/status)?$/);
    if (orderMatch) {
      const order = orders.find((o) => o.id === orderMatch[1]);
      if (!order) return jsonResponse({ detail: "Order not found" }, 404);
      if (method === "GET" && !orderMatch[2]) return jsonResponse(detailOf(order));
      if (method === "PATCH" && orderMatch[2]) {
        if (pendingStatusError) {
          const message = pendingStatusError;
          pendingStatusError = undefined;
          return jsonResponse({ detail: message }, 422);
        }
        const target = body.status as OrderStatus;
        if (target === order.status) return jsonResponse({ detail: `The order is already ${order.status}` }, 422);
        if (!MOVES[order.status].includes(target)) {
          return jsonResponse({ detail: `An order cannot move from ${order.status} to ${target}` }, 422);
        }
        const previous = order.status;
        order.status = target;
        order.next_statuses = [...MOVES[target]].sort();
        order.events.push({ id: order.events.length + 10, from_status: previous, to_status: target, note: body.note ?? null, changed_by: "admin", changed_at: new Date().toISOString() });
        return jsonResponse(detailOf(order));
      }
    }

    if (method === "GET" && path === "/api/admin/customers") {
      const q = url.searchParams.get("q")?.toLowerCase();
      let list = customerSummaries();
      if (q) list = list.filter((c) => c.shop_name.toLowerCase().includes(q) || c.mobile.includes(q));
      const items = list.map(({ purchases: _p, orders: _o, ...summary }) => summary);
      return jsonResponse({ items, total: items.length, limit: 25, offset: 0 });
    }
    const customerMatch = path.match(/^\/api\/admin\/customers\/([^/]+)$/);
    if (method === "GET" && customerMatch) {
      const customer = customerSummaries().find((c) => c.id === customerMatch[1]);
      if (!customer) return jsonResponse({ detail: "Customer not found" }, 404);
      const { purchases, orders: list, ...summary } = customer;
      return jsonResponse({
        ...summary,
        orders: list.map(({ items: _i, events: _e, next_statuses: _n, customer_id: _c, ...o }) => o),
        purchases,
        account: { has_account: false, owner_name: null, email: null, is_active: null, last_login_at: null },
      });
    }

    if (method === "GET" && path === "/api/admin/notifications") {
      const unread = notifications.filter((n) => !n.read_at);
      return jsonResponse({ items: notifications, unread_count: unread.length });
    }
    if (method === "POST" && path === "/api/admin/notifications/read-all") {
      let marked = 0;
      for (const n of notifications) if (!n.read_at) { n.read_at = new Date().toISOString(); marked += 1; }
      return jsonResponse({ marked });
    }
    const readMatch = path.match(/^\/api\/admin\/notifications\/([^/]+)\/read$/);
    if (method === "POST" && readMatch) {
      const n = notifications.find((x) => x.id === readMatch[1]);
      if (!n) return jsonResponse({ detail: "Notification not found" }, 404);
      n.read_at ??= new Date().toISOString();
      return jsonResponse(n);
    }

    if (method === "GET" && path.startsWith("/api/admin/reports/")) {
      if (reportsFailures > 0) {
        reportsFailures -= 1;
        return jsonResponse({ detail: "Internal error" }, 500);
      }
      return jsonResponse(reportFor(path.replace("/api/admin/reports/", ""), url.searchParams));
    }

    return jsonResponse({ detail: `not mocked: ${method} ${path}` }, 404);
  });

  vi.stubGlobal("fetch", fetchMock);
  return { calls, orders, notifications };
}

/** Gives the mock browser a session cookie, as if the administrator had signed in earlier. */
export function signedInAdmin() {
  mockSignedIn = true;
}

export function expectAdminCall(calls: AdminCall[], method: string, path: string) {
  const found = calls.find((c) => c.method === method && c.path === path);
  expect(found, `${method} ${path} was not called`).toBeDefined();
  return found!;
}
