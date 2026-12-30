import { need, found } from "./core.mjs";
import { session } from "./auth.mjs";
import {
  standard,
  columns,
  required,
  identityLabels,
} from "../src/admin/components/layout.ts";
import { calculate } from "../src/admin/components/invoice.ts";
import { makePdf } from "./pdf.mjs";
function strings(obj, keys, max) {
  return Object.fromEntries(
    keys.map((k) => {
      need(typeof obj?.[k] === "string" && obj[k].length <= max);
      return [k, obj[k].trim()];
    }),
  );
}
export function identity(obj) {
  const data = strings(obj, Object.keys(identityLabels), 150);
  need(data.shop && data.address, 422, "Enter a business name and address.");
  return data;
}
function validate(v) {
  const layout = strings(v, ["title", "buyer", "charge", "signature"], 50);
  const { paper, font, align, color, order, grid } = v;
  need(
    layout.title &&
      ["a4", "a5", "letter"].includes(paper) &&
      ["helvetica", "times"].includes(font) &&
      ["center", "left", "right"].includes(align) &&
      typeof grid === "boolean" &&
      typeof color === "string" &&
      /^#[0-9a-f]{6}$/i.test(color),
  );
  need(
    Array.isArray(order) &&
      new Set(order).size === order.length &&
      order.every((k) => typeof k === "string" && Object.hasOwn(columns, k)) &&
      required.every((k) => order.includes(k)),
  );
  const labels = strings(v.labels, Object.keys(columns), 24);
  need(order.every((k) => labels[k]));
  return {
    ...layout,
    ...strings(v, ["terms"], 300),
    paper,
    font,
    align,
    color,
    grid,
    labels,
    order,
  };
}
export async function readSetting(db, key) {
  const row = await db.one("select value from app_settings where key=$1", [
    key,
  ]);
  return row ? JSON.parse(row.value) : null;
}
export async function setting(db, key, value) {
  await db.rows(
    "insert into app_settings(key,value) values($1,$2) on conflict(key) do update set value=excluded.value,updated_at=now()",
    [key, JSON.stringify(value)],
  );
  return { saved: true };
}
export async function templates(ctx, active) {
  await session(ctx, "admin");
  need(ctx.user?.role === "super_admin", 403);
  const [, slug, action] = ctx.name.split("/");
  const stores = await active(ctx.db);
  const { method, b } = ctx;
  if (!slug && method === "GET")
    return [...stores.values()].map((s) => ({
      slug: s.slug,
      name: s.name,
      locked: s.slug === "amrut",
    }));
  const seller =
    slug === "sample" && action === "preview" && method === "POST"
      ? { name: "Sample Wholesale" }
      : found(stores.get(slug));
  need(slug !== "amrut", 403, "Amrut Traders uses its original template.");
  if (method === "GET")
    return {
      layout: (await readSetting(seller.db, "invoice_layout")) || standard(),
    };
  if (method === "PATCH" && !action && b.reset === true)
    return setting(seller.db, "invoice_layout", null);
  const layout = validate(b);
  if (method === "POST" && action === "preview") {
    const s = {
      shop: seller.name,
      address: "Business address, Mehkar",
      gstin: "GSTIN",
      phone: "9000000000",
      email: "shop@example.com",
      licence: "123456",
      jurisdiction: "Mehkar",
      bank: "Sample bank",
      account: "000000",
      ifsc: "EXAMPLE",
    };
    const d = {
      buyer: "Sample customer",
      address: "Mehkar",
      gstin: "",
      mobile: "9000000000",
      number: "PREVIEW",
      date: "2026-01-01",
      tax: "split",
      rounding: "rupee",
      hamali: "0",
      memo: "TO PAY",
      note: "",
      lines: [
        {
          label: "Sample product",
          hsn: "1234",
          pack: "Box",
          qty: "2",
          rate: "100",
          mrp: "110",
          gst: "5",
          free: "",
          discount: "0",
        },
      ],
    };
    return { pdf: makePdf(s, d, calculate(d), true, layout) };
  }
  need(method === "PATCH" && !action, 405);
  return setting(seller.db, "invoice_layout", layout);
}
