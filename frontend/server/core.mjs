import pg from "pg";
import { randomBytes, createHash } from "node:crypto";
import bcrypt from "bcryptjs";
// Preserve the original seller's connection when adding a separate marketplace login database.
export const marketConfig = JSON.parse(process.env.MEHKAR_DATABASES || "null");
export const centralUrl = marketConfig?.hub || process.env.DATABASE_URL;
export const pool = new pg.Pool({
  connectionString: centralUrl,
  max: 3,
  idleTimeoutMillis: 5000,
  connectionTimeoutMillis: 10000,
});
pool.on("error", (e) => console.error("Database connection error", e.code));
export const fail = (status = 422, detail = "Check the submitted details") => {
  throw Object.assign(new Error(detail), { safe: true, status });
};
export const need = (value, status, detail) => value || fail(status, detail);
export const found = (value) => need(value, 404, "Record not found");
export const token = () => randomBytes(32).toString("hex");
export const digest = (x) => createHash("sha256").update(x).digest("hex");
export const mobile = (x) => {
  const m = String(x || "")
    .replace(/[\s()-]/g, "")
    .replace(/^(?:\+?91|0)(?=\d{10}$)/, "");
  need(/^[6-9]\d{9}$/.test(m));
  return m;
};
export const clean = (s, n = 150) => {
  need(typeof s === "string" && s.trim().length >= 2 && s.length <= n);
  return s.trim();
};
export const email = (s) => {
  s = clean(s, 240).toLowerCase();
  need(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s));
  return s;
};
export const password = async (s, c, min = 12) => {
  need(
    typeof s === "string" &&
      s === c &&
      s.length >= min &&
      Buffer.byteLength(s) <= 72,
    422,
    "Check password length and confirmation",
  );
  return bcrypt.hash(s, 12);
};
export function page(items, q) {
  const limit = Math.min(100, Math.max(1, Number(q.limit) || 25)),
    offset = Math.max(0, Number(q.offset) || 0);
  return {
    items: items.slice(offset, offset + limit),
    total: items.length,
    limit,
    offset,
  };
}
export const search = (s, q) =>
  !q || String(s).toLowerCase().includes(String(q).trim().toLowerCase());
export const adminFields =
  "id,email,display_name,role,is_active,created_at,last_login_at";
export const config = async (db) => ({
  store_name: process.env.STORE_NAME || "Amrut Traders",
  platform_name: "AgencyFlow",
  currency: "INR",
  password_reset_available: false,
  whatsapp_number: process.env.WHATSAPP_SHARE_NUMBER || null,
  show_order_total:
    (
      await db.one(
        "select value from app_settings where key='show_order_total'",
      )
    )?.value === "true",
});
export function dbFor(client) {
  const rows = async (sql, args = []) => (await client.query(sql, args)).rows;
  const one = async (...args) => (await rows(...args))[0];
  return {
    rows,
    one,
    async write(table, data, id) {
      const keys = Object.keys(data),
        args = Object.values(data);
      need(keys.length);
      const sql = id
        ? "update " +
          table +
          " set " +
          keys.map((k, i) => k + "=$" + (i + 1)).join(",") +
          ",updated_at=now() where id=$" +
          args.push(id)
        : "insert into " +
          table +
          " (id," +
          keys.join(",") +
          ") values(gen_random_uuid()," +
          keys.map((_, i) => "$" + (i + 1)).join(",") +
          ")";
      return found(await one(sql + " returning *", args));
    },
  };
}
