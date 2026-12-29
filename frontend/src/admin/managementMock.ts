import { vi } from "vitest";
import { jsonResponse } from "@/test/apiMock";

/**
 * In-memory administrator API for the management pages. It enforces the same rules as the
 * server: a session cookie for every call, CSRF on every change, super-admin-only routes, and
 * the same messages for refusals and conflicts. Data is held in memory only.
 */
export const MGMT_CSRF = "csrf-management-test";
export const MGMT_EMAIL = "owner@test.example";
export const MGMT_PASSWORD = "admin-pass-2026";

export interface MgmtOptions {
  role?: "super_admin" | "admin";
  /** Agencies that already have products (deleting them is refused). */
  referencedAgencies?: string[];
  /** Start signed in (session cookie present). */
  signedIn?: boolean;
}

export interface MgmtCall { method: string; path: string; headers: Record<string, string>; body: unknown }

export function installManagementMock(options: MgmtOptions = {}) {
  const calls: MgmtCall[] = [];
  const role = options.role ?? "super_admin";
  let signedIn = options.signedIn ?? true;
  let password = MGMT_PASSWORD;
  const me = { id: "admin-1", email: MGMT_EMAIL, display_name: "Test Owner", role, is_active: true, last_login_at: null, created_at: "2026-01-01T00:00:00Z" };
  const users = [
    { ...me },
    { id: "admin-2", email: "staff@test.example", display_name: "Staff Member", role: "admin", is_active: true, last_login_at: null, created_at: "2026-01-02T00:00:00Z" },
  ];
  const agencies: Record<string, unknown>[] = [
    { id: "ag-1", slug: "kisan-oils", name: "Kisan Oils", description: null, logo_url: null, is_active: true, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" },
  ];
  const brands: Record<string, unknown>[] = [];
  const categories: Record<string, unknown>[] = [
    { id: "c-1", parent_id: null, name: "Edible Oils", slug: "edible-oils", description: null, sort_order: 0, is_active: true },
  ];
  const products: Record<string, unknown>[] = [];
  const variants: Record<string, unknown>[] = [];
  const history: { id: number; variant_id: string; old_price: string; new_price: string; changed_by: string; changed_at: string }[] = [];
  const referenced = new Set(options.referencedAgencies ?? []);
  let seq = 100;
  const newId = (prefix: string) => `${prefix}-${seq++}`;
  const nowIso = () => new Date().toISOString();

  const fail = (status: number, detail: string) => jsonResponse({ detail }, status);

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = init?.method ?? "GET";
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const path = url.pathname;
    calls.push({ method, path, headers, body });

    if (path === "/api/catalog/config") return jsonResponse({ store_name: "Test Mart", platform_name: "AgencyFlow", currency: "INR", whatsapp_number: null, password_reset_available: false });
    if (path === "/api/catalog/agencies" || path === "/api/catalog/categories") return jsonResponse([]);

    if (method === "POST" && path === "/api/admin/login") {
      if (body?.email !== MGMT_EMAIL || body?.password !== password) return fail(401, "Email or password is incorrect");
      signedIn = true;
      return jsonResponse({ user: me, csrf_token: MGMT_CSRF, expires_at: "2099-01-01T00:00:00Z" });
    }
    if (method === "GET" && path === "/api/admin/session") {
      return signedIn ? jsonResponse({ authenticated: true, role, user: me, csrf_token: MGMT_CSRF }) : fail(401, "Admin login required");
    }
    if (method === "POST" && path === "/api/admin/logout") {
      signedIn = false;
      return jsonResponse({ logged_out: true });
    }
    if (!path.startsWith("/api/admin/")) return fail(404, `not mocked: ${path}`);
    if (!signedIn) return fail(401, "Admin login required");
    if (method !== "GET" && headers["X-CSRF-Token"] !== MGMT_CSRF) return fail(403, "Security check failed. Refresh the page and try again.");

    if (method === "GET" && path === "/api/admin/notifications") return jsonResponse({ items: [], unread_count: 0 });
    if (method === "POST" && path === "/api/admin/me/sessions/revoke-all") {
      signedIn = false;
      return jsonResponse({ revoked: 1 });
    }
    if (method === "POST" && path === "/api/admin/me/password") {
      if (body.current_password !== password) return fail(400, "Your current password is incorrect");
      password = body.new_password;
      return jsonResponse({ ok: true, other_sessions_revoked: 1 });
    }
    if (method === "POST" && path === "/api/admin/images/check") return jsonResponse({ url: body.url, valid: true, reason: null });

    // ---- agencies ----
    if (path === "/api/admin/agencies" && method === "GET") return jsonResponse(agencies);
    if (path === "/api/admin/agencies" && method === "POST") {
      if (agencies.some((a) => a.name === body.name)) return fail(409, "Duplicate agency");
      const row = { id: newId("ag"), slug: String(body.name).toLowerCase().replace(/\W+/g, "-"), description: body.description ?? null, logo_url: body.logo_url ?? null, is_active: body.is_active ?? true, created_at: nowIso(), updated_at: nowIso(), name: body.name };
      agencies.push(row);
      return jsonResponse(row, 201);
    }
    const agencyMatch = path.match(/^\/api\/admin\/agencies\/([^/]+)$/);
    if (agencyMatch) {
      const agency = agencies.find((a) => a.id === agencyMatch[1]);
      if (!agency) return fail(404, "Agency not found");
      if (method === "PATCH") { Object.assign(agency, body, { updated_at: nowIso() }); return jsonResponse(agency); }
      if (method === "DELETE") {
        if (referenced.has(agency.id as string)) return fail(409, "This agency has products or brands. Deactivate it instead of deleting it.");
        agencies.splice(agencies.indexOf(agency), 1);
        return new Response(null, { status: 204 });
      }
    }

    // ---- brands ----
    if (path === "/api/admin/brands" && method === "GET") {
      const agency = url.searchParams.get("agency_id");
      return jsonResponse(brands.filter((b) => !agency || b.agency_id === agency));
    }
    if (path === "/api/admin/brands" && method === "POST") {
      const row = { id: newId("br"), slug: String(body.name).toLowerCase(), description: body.description ?? null, logo_url: null, is_active: true, ...body };
      brands.push(row);
      return jsonResponse(row, 201);
    }
    const brandMatch = path.match(/^\/api\/admin\/brands\/([^/]+)$/);
    if (brandMatch) {
      const brand = brands.find((b) => b.id === brandMatch[1]);
      if (!brand) return fail(404, "Brand not found");
      if (method === "PATCH") { Object.assign(brand, body); return jsonResponse(brand); }
      if (method === "DELETE") { brands.splice(brands.indexOf(brand), 1); return new Response(null, { status: 204 }); }
    }

    // ---- categories ----
    if (path === "/api/admin/categories" && method === "GET") return jsonResponse(categories);
    if (path === "/api/admin/categories" && method === "POST") {
      const row = { id: newId("c"), slug: String(body.name).toLowerCase().replace(/\W+/g, "-"), description: body.description ?? null, parent_id: body.parent_id ?? null, sort_order: body.sort_order ?? 0, is_active: body.is_active ?? true, name: body.name };
      categories.push(row);
      return jsonResponse(row, 201);
    }
    const categoryMatch = path.match(/^\/api\/admin\/categories\/([^/]+)$/);
    if (categoryMatch) {
      const category = categories.find((c) => c.id === categoryMatch[1]);
      if (!category) return fail(404, "Category not found");
      if (method === "PATCH") { Object.assign(category, body); return jsonResponse(category); }
    }

    // ---- products ----
    if (path === "/api/admin/products" && method === "GET") {
      const agency = url.searchParams.get("agency_id");
      const q = url.searchParams.get("q")?.toLowerCase();
      const items = products.filter((p) => (!agency || p.agency_id === agency) && (!q || String(p.name).toLowerCase().includes(q)))
        .map((p) => ({ ...p, variant_count: variants.filter((v) => v.product_id === p.id).length }));
      return jsonResponse({ items, total: items.length, limit: 25, offset: Number(url.searchParams.get("offset") ?? 0) });
    }
    if (path === "/api/admin/products" && method === "POST") {
      const agency = agencies.find((a) => a.id === body.agency_id);
      const category = categories.find((c) => c.id === body.category_id);
      const row = { id: newId("p"), agency_name: agency?.name ?? "", category_name: category?.name ?? "", subcategory_name: null, brand_name: null, is_available: true, is_featured: false, is_active: true, description: null, image_url: null, subcategory_id: null, brand_id: null, created_at: nowIso(), updated_at: nowIso(), ...body };
      products.push(row);
      return jsonResponse({ ...row, variants: [] }, 201);
    }
    const productMatch = path.match(/^\/api\/admin\/products\/([^/]+)$/);
    if (productMatch) {
      const product = products.find((p) => p.id === productMatch[1]);
      if (!product) return fail(404, "Product not found");
      if (method === "GET") return jsonResponse({ ...product, variants: variants.filter((v) => v.product_id === product.id) });
      if (method === "PATCH") { Object.assign(product, body); return jsonResponse({ ...product, variants: variants.filter((v) => v.product_id === product.id) }); }
      if (method === "DELETE") { products.splice(products.indexOf(product), 1); return new Response(null, { status: 204 }); }
    }
    const productVariantsMatch = path.match(/^\/api\/admin\/products\/([^/]+)\/variants$/);
    if (productVariantsMatch && method === "POST") {
      if (Number(body.unit_price) <= 0) return fail(422, "Input should be greater than 0");
      if (variants.some((v) => v.product_id === productVariantsMatch[1] && v.name === body.name)) return fail(409, "A variant with this name already exists for this product");
      const row = { id: newId("v"), product_id: productVariantsMatch[1], individual_unit_name: null, individual_unit_price: null, allow_individual_units: false, is_available: true, sort_order: 0, is_active: true, updated_at: nowIso(), image_url: null, ...body };
      variants.push(row);
      return jsonResponse(row, 201);
    }
    if (path === "/api/admin/variants" && method === "GET") {
      const items = variants.map((v) => {
        const p = products.find((x) => x.id === v.product_id);
        return { id: v.id, product_id: v.product_id, product_name: p?.name ?? "", agency_name: p?.agency_name ?? "", name: v.name, sell_as: v.sell_as, pack_contents: v.pack_contents, unit_price: v.unit_price, is_active: v.is_active, is_available: v.is_available, updated_at: nowIso() };
      });
      return jsonResponse({ items, total: items.length, limit: 50, offset: 0 });
    }
    const variantMatch = path.match(/^\/api\/admin\/variants\/([^/]+)$/);
    if (variantMatch) {
      const variant = variants.find((v) => v.id === variantMatch[1]);
      if (!variant) return fail(404, "Variant not found");
      if (method === "PATCH") {
        if (body.unit_price !== undefined && body.unit_price !== variant.unit_price) {
          history.push({ id: history.length + 1, variant_id: String(variant.id), old_price: String(variant.unit_price), new_price: String(body.unit_price), changed_by: "admin", changed_at: nowIso() });
        }
        Object.assign(variant, body, { updated_at: nowIso() });
        return jsonResponse(variant);
      }
      if (method === "DELETE") {
        variants.splice(variants.indexOf(variant), 1);
        return new Response(null, { status: 204 });
      }
    }
    const historyMatch = path.match(/^\/api\/admin\/variants\/([^/]+)\/price-history$/);
    if (historyMatch && method === "GET") return jsonResponse(history.filter((h) => h.variant_id === historyMatch[1]).reverse());

    // ---- administrator accounts ----
    if (path === "/api/admin/users" && method === "GET") {
      if (role !== "super_admin") return fail(403, "Super admin role required");
      return jsonResponse(users);
    }
    if (path === "/api/admin/users" && method === "POST") {
      if (role !== "super_admin") return fail(403, "Super admin role required");
      const row = { id: newId("u"), email: body.email, display_name: body.display_name, role: body.role, is_active: true, last_login_at: null, created_at: nowIso() };
      users.push(row);
      return jsonResponse(row, 201);
    }
    const userMatch = path.match(/^\/api\/admin\/users\/([^/]+)$/);
    if (userMatch && method === "PATCH") {
      if (role !== "super_admin") return fail(403, "Super admin role required");
      if (userMatch[1] === me.id && (body.role !== undefined || body.is_active === false)) {
        return fail(422, "You cannot change your own role or disable your own account");
      }
      const target = users.find((u) => u.id === userMatch[1]);
      if (!target) return fail(404, "Administrator not found");
      Object.assign(target, body);
      return jsonResponse(target);
    }

    // ---- customers and database ----
    const accountMatch = path.match(/^\/api\/admin\/customers\/([^/]+)\/account$/);
    if (accountMatch && method === "PATCH") return jsonResponse({ customer_id: accountMatch[1], has_account: true, is_active: body.is_active });
    if (path === "/api/admin/database/status" && method === "GET") {
      if (role !== "super_admin") return fail(403, "Super admin role required");
      return jsonResponse({ database: "agencyflow", server_version: "16.4 (test)", migration_revision: "0004", checked_at: nowIso(), tables: [{ name: "orders", rows: 12 }, { name: "customers", rows: 9 }] });
    }
    if (path === "/api/admin/database/purge-expired-sessions" && method === "POST") {
      if (role !== "super_admin") return fail(403, "Super admin role required");
      return jsonResponse({ removed: 0 });
    }
    return fail(404, `not mocked: ${method} ${path}`);
  });

  vi.stubGlobal("fetch", fetchMock);
  return { calls, state: () => ({ agencies, brands, categories, products, variants, users, history, password }) };
}
