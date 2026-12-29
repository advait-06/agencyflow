import express from "express";
import cookies from "cookie-parser";
import { pool, dbFor, need, fail, digest } from "./core.mjs";
import { session } from "./auth.mjs";
import { catalog } from "./catalog.mjs";
import { order, customerOrders } from "./orders.mjs";
import { admin } from "./admin.mjs";
const app = express();
app.disable("x-powered-by");
app.use(
  (req, res, next) => {
    res.set({
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    next();
  },
  express.json({ limit: "224kb" }),
  cookies(),
);
async function route(ctx) {
  const { name, kind, method, db, b, req } = ctx;
  if (kind === "health")
    return { status: "ok", currency: "INR", platform: "AgencyFlow" };
  if (kind === "catalog") return catalog(ctx);
  if (kind === "orders") {
    await session(ctx, "customer", true);
    return order(ctx);
  }
  need(["admin", "customer"].includes(kind), 404);
  const result = await session(ctx, kind);
  if (result) return result;
  if (kind === "admin") return admin(ctx);
  if (name.split("/")[0] === "orders") return customerOrders(ctx);
  fail(404);
}
app.get("/api/images/:key", async (req, res) => {
  need(/^[a-f0-9]{64}$/.test(req.params.key), 404);
  const { rows } = await pool.query(
    "select value from app_settings where key=$1",
    ["photo:" + req.params.key],
  );
  need(rows.length, 404);
  res
    .set("Cache-Control", "public, max-age=31536000, immutable")
    .type("image/jpeg")
    .send(Buffer.from(rows[0].value, "base64"));
});
app.use("/api", async (req, res) => {
  const [, kind, ...parts] = req.path.split("/");
  const method = req.method,
    name = parts.join("/");
  if (method !== "GET" && req.get("origin"))
    need(
      new URL(req.get("origin")).host === req.get("host") ||
        req.get("origin") === process.env.STORE_ORIGIN,
      403,
      "Unrecognized storefront",
    );
  if (
    ["login", "register", "lookup", "password", "me/password"].includes(name) ||
    kind === "orders"
  ) {
    const bucket = digest(
      [kind, name, req.ip, Math.floor(Date.now() / 600000)].join(":"),
    );
    if (Math.random() < 0.05)
      await pool.query(
        "delete from api_limits where created_at<now()-interval '1 day'",
      );
    const counter = await pool.query(
      "insert into api_limits(id,hits) values($1,1) on conflict(id) do update set hits=api_limits.hits+1 returning hits",
      [bucket],
    );
    need(
      counter.rows[0].hits <= (kind === "orders" ? 60 : 30),
      429,
      "Please try again later",
    );
  }
  const client = await pool.connect();
  try {
    await client.query("begin");
    const data = await route({
      req,
      res,
      method,
      kind,
      name,
      q: req.query,
      b: req.body || {},
      db: dbFor(client),
    });
    await client.query("commit");
    res.json(data);
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
});
app.use((e, req, res, next) => {
  res.removeHeader("Set-Cookie");
  const status = e.safe
    ? e.status
    : e.code === "23505" || e.code === "23503"
      ? 409
      : e.code?.startsWith?.("22") ||
          e.code?.startsWith?.("23") ||
          e.status === 400
        ? 422
        : 500;
  if (status === 500) console.error("API error", e.code || e.name);
  res.status(status).json({
    detail: e.safe
      ? e.message
      : status === 409
        ? "Already registered or in use"
        : status === 422
          ? "Check the submitted fields"
          : "Service unavailable",
  });
});
app.listen(Number(process.env.PORT || 8080), process.env.HOST || "127.0.0.1");
