// @vitest-environment node
/**
 * Live integration test against a running backend. It creates its own agencies and
 * products through the admin API, so it works on any database, and then runs the
 * customer flow over HTTP. Run with:
 *   E2E_API_URL=http://localhost:8000 E2E_ADMIN_PASSWORD='...' npm run test:live
 */
import { describe, expect, it } from "vitest";

const API = process.env.E2E_API_URL;
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD;
const run = API && ADMIN_EMAIL && ADMIN_PASSWORD ? describe : describe.skip;
const MONEY_KEY = /price|amount|value|gst|payable|subtotal|grand|total(?!_units)/i;

function noMoneyKeys(value: unknown, path = "$"): void {
  if (Array.isArray(value)) value.forEach((item, i) => noMoneyKeys(item, `${path}[${i}]`));
  else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      expect(key, `money-like key at ${path}.${key}`).not.toMatch(MONEY_KEY);
      noMoneyKeys(child, `${path}.${key}`);
    }
  }
}

/** An administrator session: the HTTP-only cookie value and the CSRF token, held together for the test. */
function sessionOf(login: { cookie: string; csrf: string }): string {
  return `${login.cookie}|${login.csrf}`;
}

async function call(method: string, path: string, body?: unknown, session?: string) {
  const [cookie, csrf] = session ? session.split("|") : [undefined, undefined];
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = `agencyflow_admin=${cookie}`;
  if (csrf && method !== "GET") headers["X-CSRF-Token"] = csrf;
  const response = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

async function adminLogin(): Promise<{ cookie: string; csrf: string }> {
  const response = await fetch(`${API}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  if (!response.ok) throw new Error(`admin login failed: ${response.status}`);
  const setCookie = response.headers.get("set-cookie") ?? "";
  const cookie = /agencyflow_admin=([^;]+)/.exec(setCookie)?.[1] ?? "";
  const body = (await response.json()) as { csrf_token: string };
  return { cookie, csrf: body.csrf_token };
}

const unique = Date.now().toString(36);
const mobile = `9${String(Date.now()).slice(-9)}`;

run("live backend: customer marketplace flow", () => {
  let token = "";
  const ids: Record<string, string> = {};

  it("logs in as the administrator", async () => {
    const login = await adminLogin();
    token = sessionOf(login);
    expect(token).toContain("|");
  });

  it("creates two agencies with same-named products (admin API)", async () => {
    for (const [key, name, price] of [["a", `Agency A ${unique}`, "1200.00"], ["b", `Agency B ${unique}`, "1350.00"]] as const) {
      const agency = await call("POST", "/api/admin/agencies", { name, description: "E2E agency" }, token);
      expect(agency.status).toBe(201);
      const category = await call("POST", "/api/admin/categories", { name: `Oils ${key} ${unique}` }, token);
      const product = await call("POST", "/api/admin/products", {
        agency_id: agency.data.id, category_id: category.data.id, name: `Sunflower Oil ${unique}`,
      }, token);
      expect(product.status).toBe(201);
      const variant = await call("POST", `/api/admin/products/${product.data.id}/variants`, {
        name: "1 L pouch", sell_as: "Box", pack_contents: "12 × 1 L pouches", unit_price: price, stock:100,
      }, token);
      expect(variant.status).toBe(201);
      ids[`agency${key}`] = agency.data.slug;
      ids[`product${key}`] = product.data.id;
      ids[`variant${key}`] = variant.data.id;
    }
  });

  it("lists both agencies publicly, with no admin data", async () => {
    const r = await call("GET", "/api/catalog/agencies");
    expect(r.status).toBe(200);
    const slugs = r.data.map((a: { slug: string }) => a.slug);
    expect(slugs).toContain(ids.agencya);
    expect(slugs).toContain(ids.agencyb);
    noMoneyKeys(r.data.filter((a: { slug: string }) => a.slug === ids.agencya)); // agency data has no money fields
  });

  it("keeps same-named products separate per agency", async () => {
    const r = await call("GET", `/api/catalog/products?q=${encodeURIComponent(`Sunflower Oil ${unique}`)}&limit=10`);
    expect(r.status).toBe(200);
    expect(r.data.total).toBe(2);
    const agencies = r.data.items.map((i: { agency: { slug: string } }) => i.agency.slug).sort();
    expect(agencies).toEqual([ids.agencya, ids.agencyb].sort());
  });

  it("places one order across both agencies; the response carries no money", async () => {
    const body = {
      shop_name: "E2E Sharma Stores",
      mobile,
      client_request_id: `e2e-${unique}`,
      items: [
        { variant_id: ids.varianta, quantity: 5 },
        { variant_id: ids.variantb, quantity: 2 },
      ],
    };
    const r = await call("POST", "/api/orders", body);
    expect(r.status).toBe(201);
    expect(r.data.order_number).toMatch(/^ORD-[A-F0-9]{16}$/);
    expect(r.data.total_units).toBe(7);
    expect(r.data.items.map((i: { agency_name: string }) => i.agency_name).length).toBe(2);
    noMoneyKeys(r.data);

    // Same request id returns the same order rather than a duplicate.
    const again = await call("POST", "/api/orders", body);
    expect(again.data.order_number).toBe(r.data.order_number);
    ids.order = r.data.order_number;
  });

  it("refuses client-supplied prices", async () => {
    const r = await call("POST", "/api/orders", {
      shop_name: "Price Tamper", mobile, client_request_id: `tamper-${unique}`,
      items: [{ variant_id: ids.varianta, quantity: 1, unit_price: "1.00" }],
    });
    expect(r.status).toBe(422);
  });

  it("looks the order up only with the matching mobile number", async () => {
    const ok = await call("GET", `/api/orders/lookup?order_number=${ids.order}&mobile=${mobile}`);
    expect(ok.status).toBe(200);
    expect(ok.data.items).toHaveLength(2);
    const wrong = await call("GET", `/api/orders/lookup?order_number=${ids.order}&mobile=9000000000`);
    expect(wrong.status).toBe(404);
  });

  it("hides a deactivated product from customers and refuses it at checkout", async () => {
    await call("POST", `/api/admin/products/${ids.producta}/deactivate`, undefined, token);
    const detail = await call("GET", `/api/catalog/products/${ids.producta}`);
    expect(detail.status).toBe(404);
    const order = await call("POST", "/api/orders", {
      shop_name: "Late Shop", mobile, client_request_id: `late-${unique}`,
      items: [{ variant_id: ids.varianta, quantity: 1 }],
    });
    expect(order.status).toBe(422);
    expect(order.data.detail).toContain("no longer available");
  });
});

run("live backend: admin order management", () => {
  let token = "";
  let productVariant = "";
  let agencySlug = "";
  const shopMobile = `8${String(Date.now()).slice(-9)}`;
  const shopName = `Live Shop ${unique}`;
  let orderNumber = "";
  let orderId = "";

  it("sets up an agency and product to order", async () => {
    token = sessionOf(await adminLogin());
    const agency = await call("POST", "/api/admin/agencies", { name: `Admin Agency ${unique}` }, token);
    const category = await call("POST", "/api/admin/categories", { name: `Admin Oils ${unique}` }, token);
    const product = await call("POST", "/api/admin/products", {
      agency_id: agency.data.id, category_id: category.data.id, name: `Mustard Oil ${unique}`,
    }, token);
    const variant = await call("POST", `/api/admin/products/${product.data.id}/variants`, {
      name: "5 L jar", sell_as: "Box", pack_contents: "4 × 5 L jars", unit_price: "2100.00", stock:100,
    }, token);
    productVariant = variant.data.id;
    agencySlug = agency.data.slug;
    expect(productVariant).toBeTruthy();
  });

  it("a shop places an order, and it appears in the admin's order list with its value", async () => {
    const placed = await call("POST", "/api/orders", {
      shop_name: shopName, mobile: shopMobile, client_request_id: `admin-e2e-${unique}`,
      items: [{ variant_id: productVariant, quantity: 3 }],
    });
    expect(placed.status).toBe(201);
    orderNumber = placed.data.order_number;
    const found = await call("GET", `/api/admin/orders?q=${orderNumber}`, undefined, token);
    expect(found.data.total).toBe(1);
    expect(found.data.items[0].internal_value).toBe("6300.00");
    orderId = found.data.items[0].id;
  });

  it("an alert is raised for the new order", async () => {
    const alerts = await call("GET", "/api/admin/notifications", undefined, token);
    expect(alerts.data.items.some((a: { title: string }) => a.title === `New order ${orderNumber}`)).toBe(true);
  });

  it("the admin confirms the order, and the shop sees the new status", async () => {
    const changed = await call("PATCH", `/api/admin/orders/${orderId}/status`, { status: "confirmed", note: "Phoned the shop" }, token);
    expect(changed.status).toBe(200);
    expect(changed.data.events.map((e: { to_status: string }) => e.to_status)).toEqual(["pending", "confirmed"]);
    const lookup = await call("GET", `/api/orders/lookup?order_number=${orderNumber}&mobile=${shopMobile}`);
    expect(lookup.data.status).toBe("confirmed");
    noMoneyKeys(lookup.data);
  });

  it("an impossible move is refused", async () => {
    const back = await call("PATCH", `/api/admin/orders/${orderId}/status`, { status: "pending" }, token);
    expect(back.status).toBe(422);
    expect(back.data.detail).toContain("cannot move from confirmed to pending");
  });

  it("the customer directory and cumulative purchases reflect the order", async () => {
    const customers = await call("GET", `/api/admin/customers?q=${shopMobile}`, undefined, token);
    expect(customers.data.total).toBe(1);
    const customer = customers.data.items[0];
    expect(customer.active_units).toBe(3);
    const detail = await call("GET", `/api/admin/customers/${customer.id}`, undefined, token);
    expect(detail.data.purchases[0].total_quantity).toBe(3);
    expect(detail.data.purchases[0].agency_name).toContain("Admin Agency");
    void agencySlug;
  });

  it("admin figures are never returned by public endpoints", async () => {
    const lookup = await call("GET", `/api/orders/lookup?order_number=${orderNumber}&mobile=${shopMobile}`);
    expect(JSON.stringify(lookup.data)).not.toMatch(/internal_value|line_amount|active_value/);
  });
});

run("live backend: reports", () => {
  let token = "";
  const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

  it("logs in as the administrator", async () => {
    const login = await adminLogin();
    token = sessionOf(login);
    expect(token).toContain("|");
  });

  it("reports include the orders placed today, in internal figures", async () => {
    const day = today();
    const summary = await call("GET", `/api/admin/reports/summary?date_from=${day}&date_to=${day}`, undefined, token);
    expect(summary.status).toBe(200);
    expect(summary.data.active_orders).toBeGreaterThanOrEqual(1);
    expect(Number(summary.data.internal_order_value)).toBeGreaterThan(0);

    const series = await call("GET", `/api/admin/reports/sales-by-day?date_from=${day}&date_to=${day}`, undefined, token);
    expect(series.data.days).toHaveLength(1);
    expect(series.data.days[0].order_count).toBe(summary.data.active_orders);
  });

  it("reports are never available without a login", async () => {
    const r = await call("GET", "/api/admin/reports/summary");
    expect(r.status).toBe(401);
  });

  it("a state change without the CSRF header is refused", async () => {
    const [cookie] = token.split("|");
    const response = await fetch(`${API}/api/admin/agencies`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: `agencyflow_admin=${cookie}` },
      body: JSON.stringify({ name: `No CSRF ${unique}` }),
    });
    expect(response.status).toBe(403);
  });
});

run("customer account and visibility controls on a disposable database", () => {
  it("separates customer sessions and honors server-side pricing rules", async () => {
    const admin = sessionOf(await adminLogin());
    const pw = crypto.randomUUID();
    const phone = "8" + mobile.slice(1);
    const response = await fetch(API + "/api/customer/register", {
      method: "POST", headers: {"Content-Type":"application/json"},
      body: JSON.stringify({mobile:phone,shop_name:"Account shop",owner_name:"Shop Owner",password:pw,confirm_password:pw})
    });
    expect(response.status).toBe(201);
    const cookie = response.headers.get("set-cookie")!.split(";")[0];
    const headers = {Cookie:cookie,"X-CSRF-Token":(await response.json()).csrf_token,"Content-Type":"application/json"};
    const get = (path:string) => fetch(API + path,{headers});
    expect((await get("/api/admin/session")).status).toBe(401);
    const products = (await call("GET","/api/catalog/products")).data.items;
    const variant = products.find((p:{is_available:boolean})=>p.is_available).variants[0];
    const placed = await fetch(API+"/api/orders",{method:"POST",headers,body:JSON.stringify({
      shop_name:"Account shop",mobile:phone,client_request_id:crypto.randomUUID(),items:[{variant_id:variant.id,quantity:2}]
    })});
    expect(placed.status).toBe(201);
    expect(await placed.json()).not.toHaveProperty("order_total");
    const mine = (await (await get("/api/customer/orders")).json()).items;
    expect(mine).toHaveLength(1);
    const path = "/api/customer/orders/"+mine[0].id;
    try {
      expect((await call("PATCH","/api/admin/settings/order-total",{show_order_total:true},admin)).status).toBe(200);
      expect(Number((await (await get(path)).json()).order_total)).toBe(Number(variant.unit_price)*2);
    } finally {
      await call("PATCH","/api/admin/settings/order-total",{show_order_total:false},admin);
    }
    expect(await (await get(path)).json()).not.toHaveProperty("order_total");
    await fetch(API+"/api/customer/logout",{method:"POST",headers});
    expect((await get(path)).status).toBe(401);
  });
});
