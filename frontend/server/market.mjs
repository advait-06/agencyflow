import {templates} from "./templates.mjs"
import { review } from "./applications.mjs";
import pg from "pg";
import {
  marketConfig,
  centralUrl,
  pool,
  dbFor,
  need,
  fail,
  found,
  config,
  page,
} from "./core.mjs";
import { catalog } from "./catalog.mjs";
import { order, customerOrders } from "./orders.mjs";
import { session } from "./auth.mjs";

// Only server configuration can register a seller or supply its connection.
const fixed = new Map(),
  slots = new Map();
export const stores = {
  get size() {
    return fixed.size + slots.size;
  },
};
const databaseKey = (url) => {
  const parsed = new URL(url);
  return parsed.host.replace("-pooler.", ".") + parsed.pathname;
};
const configured = marketConfig
  ? [
      { slug: "amrut", name: "Amrut Traders", url: process.env.DATABASE_URL },
      ...marketConfig.slots.map((url, i) => ({
        slug: "seller-" + (i + 1),
        name: "Reserved",
        url,
        reserve: true,
      })),
    ]
  : JSON.parse(process.env.MEHKAR_SELLERS || "[]");
const databases = new Set(centralUrl ? [databaseKey(centralUrl)] : []);
for (const { slug, name, url, reserve } of configured) {
  if (
    !/^[a-z0-9-]+$/.test(slug) ||
    !name ||
    !url ||
    fixed.has(slug) ||
    slots.has(slug) ||
    databases.has(databaseKey(url))
  )
    throw Error("Check seller configuration");
  databases.add(databaseKey(url));
  const connection = new pg.Pool({
    connectionString: url,
    max: 3,
    idleTimeoutMillis: 5000,
    connectionTimeoutMillis: 10000,
  });
  connection.on("error", (e) => console.error("Seller database error", e.code));
  (reserve ? slots : fixed).set(slug, {
    slug,
    name,
    connection,
    db: dbFor(connection),
  });
}
export async function transact(connection, run) {
  const client = await connection.connect();
  try {
    await client.query("begin");
    const result = await run(dbFor(client));
    await client.query("commit");
    return result;
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}
export async function profile(db, seller) {
  const row = await db.one(
    "select value from app_settings where key='shop_profile'",
  );
  if (!row && seller.slug === "amrut" && process.env.INVOICE_SHOP) {
    return JSON.parse(process.env.INVOICE_SHOP);
  }
  return row
    ? JSON.parse(row.value)
    : {
        shop: seller.name,
        address: "Mehkar",
        phone: "",
        email: "",
        gstin: "",
        jurisdiction: "Mehkar",
        licence: "",
        bank: "",
        account: "",
        ifsc: "",
      };
}
async function identity(s) {
  const shop = await profile(s.db, s);
  return {
    slug: s.slug,
    name: shop.shop,
    address: shop.address,
    show_order_total: (await config(s.db)).show_order_total,
  };
}
async function collect(sellers, fn) {
  const results = await Promise.all(
    sellers.map(async (s) => {
      try {
        return await fn(s);
      } catch (e) {
        if (e.safe && e.status === 404) return [];
        throw e;
      }
    }),
  );
  return results.flat();
}
const newest = (a, b) => +new Date(b.created_at) - +new Date(a.created_at);
async function browse(ctx, sellers) {
  const { name, q, method } = ctx;
  need(method === "GET", 405);
  if (name === "config")
    return {
      ...(await config(ctx.db)),
      store_name: "Mehkar Marketplace",
      sellers: await Promise.all(sellers.map(identity)),
      show_order_total: false,
    };
  const [kind, id] = name.split("/");
  const rows = await collect(sellers, async (s) => {
    const seller = await identity(s);
    const data = await catalog({ ...ctx, db: s.db, unpaged: true });
    const list = Array.isArray(data) ? data : [data];
    return list.map((item) => {
      if (kind === "products")
        item.agency.name = seller.name + " · " + item.agency.name;
      if (kind === "agencies" || kind === "brands")
        item.name = seller.name + " · " + item.name;
      return { ...item, seller };
    });
  });
  if (id) return found(rows[0]);
  if (kind === "products")
    return page(
      rows.sort(
        q.sort === "name" ? (a, b) => a.name.localeCompare(b.name) : newest,
      ),
      q,
    );
  return rows;
}
async function active(db) {
  const result = new Map(fixed);
  if (slots.size)
    for (const row of await db.rows(
      "select slot,shop,id from seller_applications where status='approved'",
    )) {
      const seller = slots.get(row.slot);
      if (!seller) continue;
      const marker = await seller.db.one(
        "select value from app_settings where key='application_id'",
      );
      if (marker?.value === row.id)
        result.set(row.slot, { ...seller, name: row.shop });
    }
  return result;
}
export async function market(ctx, route) {
  if (ctx.kind === "platform") {
    need(slots.size, 404);
    if(ctx.name.split("/")[0]==="templates")return templates(ctx,active)
    return review(ctx, slots, transact, [...fixed.values()]);
  }
  const stores = await active(ctx.db);

  const { name, kind, req, res, method, q, b } = ctx;
  const sellers = [...stores.values()];
  if (kind === "admin") {
    const login = name === "login" && method === "POST";
    const seller = stores.get(login ? b.seller : req.cookies.mehkar_store);
    need(seller, 401, "Select your wholesale business and sign in.");
    // The routing cookie alone grants nothing. All auth, CSRF and writes use the same seller database.
    return transact(seller.connection, async (db) => {
      const result = await route({ ...ctx, db, seller });
      if (login)
        res.cookie("mehkar_store", seller.slug, {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.LOCAL_MARKET_PREVIEW !== "yes",
          path: "/",
        });
      if ((login || name === "session") && result?.user)
        result.user.shop = (await profile(db, seller)).shop;
      return result;
    });
  }
  if (kind === "catalog")
    return browse(ctx, q.seller ? [found(stores.get(q.seller))] : sellers);
  if (kind === "orders") {
    await session(ctx, "customer", true);
    if (method === "POST") {
      const seller = found(stores.get(b.seller));
      const { seller: slug, ...body } = b;
      return transact(seller.connection, (db) =>
        order({ ...ctx, db, b: body, marketplace: true }),
      );
    }
    const matches = await collect(sellers, async (s) => ({
      ...(await order({ ...ctx, db: s.db })),
      seller: await identity(s),
    }));
    return found(matches[0]);
  }
  if (kind === "customer" && name.split("/")[0] === "orders") {
    await session(ctx, "customer");
    const rows = await collect(sellers, async (s) => {
      const seller = await identity(s);
      const data = await customerOrders({
        ...ctx,
        db: s.db,
        marketplace: true,
      });
      return (Array.isArray(data) ? data : [data]).map((o) => ({
        ...o,
        seller,
      }));
    });
    return name.split("/")[1] ? found(rows[0]) : page(rows.sort(newest), q);
  }
  return route(ctx);
}
export async function photo(key) {
  for (const db of stores.size
    ? [...(await active(dbFor(pool))).values()].map((s) => s.db)
    : [dbFor(pool)]) {
    const result = await db.one("select value from app_settings where key=$1", [
      "photo:" + key,
    ]);
    if (result) return Buffer.from(result.value, "base64");
  }
  fail(404);
}
