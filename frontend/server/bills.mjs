import { need, found } from "./core.mjs";
import { calculate } from "../src/admin/components/invoice.ts";
import { makePdf } from "./pdf.mjs";

export async function archive({ db, method, name, q }) {
  need(method === "GET", 405);
  const [, number] = name.split("/");
  if (number) {
    need(/^(AF|TEST)-\d{6,10}$/.test(number), 404);
    const bill = found(
      await db.one("select value from app_settings where key=$1", [
        "bill:" + number,
      ]),
    );
    const pdf = found(
      await db.one("select value from app_settings where key=$1", [
        "pdf:" + number,
      ]),
    );
    return { ...JSON.parse(bill.value), pdf: pdf.value };
  }
  const offset = Math.max(0, parseInt(q.offset, 10) || 0);
  const search = String(q.q || "").slice(0, 120);
  const rows = await db.rows(
    `select value::jsonb as record,count(*) over()::int as total from app_settings
    where key like 'bill:%' and strpos(lower(concat_ws(' ',value::jsonb->>'buyer',value::jsonb->>'mobile',value::jsonb->>'number',value::jsonb->>'orderNumber')),lower($1))>0
    order by created_at desc,key desc limit 25 offset $2`,
    [search, offset],
  );
  return { items: rows.map((x) => x.record), total: rows[0]?.total || 0 };
}

export async function issue(ctx, order, shop,layout) {
  const { db, b, user } = ctx;
  const demo = /demo|test only/i.test(order.shop_name_snapshot) || order.demo;
  const prefix = demo ? "TEST" : "AF";
  const counter = "sequence:" + prefix;
  // The outer request transaction owns this lock until the PDF and counter are both committed.
  await db.rows("select pg_advisory_xact_lock(hashtext($1))", [counter]);
  const prev = await db.one("select value from app_settings where key=$1", [
    "issued:" + order.id,
  ]);
  if (prev) {
    const saved = found(
      await db.one("select value from app_settings where key=$1", [
        "bill:" + prev.value,
      ]),
    );
    return JSON.parse(saved.value);
  }
  need(order.status !== "cancelled", 409, "Cancelled orders cannot be billed.");
  need(
    ["rupee", "exact"].includes(b.rounding) && /^\d{4}-\d\d-\d\d$/.test(b.date),
    422,
  );
  const serial = await db.one(
    `insert into app_settings(key,value) values($1,'1') on conflict(key) do update set value=(app_settings.value::int+1)::text,updated_at=now() returning value`,
    [counter],
  );
  const number = prefix + "-" + serial.value.padStart(6, "0");
  const draft = { ...b, number };
  const totals = calculate(draft);
  need(totals.valid, 422, "Check quantities, rates and invoice details.");
  const bill = {
    number,
    orderId: order.id,
    orderNumber: order.order_number,
    buyer: b.buyer,
    mobile: b.mobile,
    date: b.date,
    total: totals.total,
    demo,
    issuedBy: user.id,
  };
  const pdf = makePdf(shop, draft, totals, demo,layout);
  await db.rows(
    `insert into app_settings(key,value) values ($1,$2),($3,$4),($5,$6),($7,$8)`,
    [
      "bill:" + number,
      JSON.stringify(bill),
      "pdf:" + number,
      pdf,
      "issued:" + order.id,
      number,
      "snapshot:" + number,
      JSON.stringify({ draft, shop,layout }),
    ],
  );
  return bill;
}
