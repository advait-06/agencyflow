import type { AdminOrderDetail } from "../types";
export type Shop = Record<
  | "shop"
  | "address"
  | "gstin"
  | "phone"
  | "email"
  | "jurisdiction"
  | "licence"
  | "bank"
  | "account"
  | "ifsc",
  string
>;
export type Line = Record<
  | "id"
  | "hsn"
  | "label"
  | "pack"
  | "gst"
  | "mrp"
  | "qty"
  | "free"
  | "discount"
  | "rate",
  string
>;
export type Draft = Record<
  | "buyer"
  | "address"
  | "gstin"
  | "mobile"
  | "number"
  | "date"
  | "memo"
  | "note"
  | "rounding"
  | "hamali"
  | "tax",
  string
> & { lines: Line[];identity?:Shop };
export function initial(order: AdminOrderDetail): Draft {
  return {
    buyer: order.shop_name,
    address: "",
    gstin: "",
    mobile: order.mobile,
    number: order.order_number.replace(/^ORD-/, ""),
    date: new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(
      new Date(),
    ),
    memo: "TO PAY",
    note: "",
    rounding: "rupee",
    hamali: "0",
    tax: "split",
    lines: order.items.map((i) => ({
      id: i.id,
      hsn: "",
      label: i.variant_name.startsWith("Free · ") ? i.product_name+" (Free)" : i.product_name,
      pack: i.sell_as + " · " + i.pack_contents,
      gst: String(i.gst_rate ?? 5),
      mrp: "",
      qty: String(i.quantity),
      free: "",
      discount: "",
      rate: i.unit_price,
    })),
  };
}
const amount = (s: string) =>
  /^\d{1,9}(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : NaN;
export const money = (p: number) =>
  Number.isSafeInteger(p) ? (p / 100).toFixed(2) : "—";
export function calculate(d: Draft) {
  const groups = new Map<number, number>();
  let qty = 0,
    subtotal = 0,
    free = 0;
  const lines = d.lines.map((l) => {
    const n = Number(l.qty),
      extra = Number(l.free),
      gst = d.tax === "none" ? 0 : amount(l.gst);
    const total = n * amount(l.rate) - amount(l.discount || "0");
    const valid =
      Number.isInteger(n) &&
      n > 0 &&
      n <= 99999 &&
      Number.isInteger(extra) &&
      extra >= 0 &&
      extra <= 99999 &&
      gst >= 0 &&
      gst <= 10000 &&
      Number.isSafeInteger(total) &&
      total >= 0 &&
      Number.isFinite(amount(l.mrp || "0")) &&
      l.label.trim().length > 0;
    qty += n;
    free += extra;
    subtotal += total;
    groups.set(gst, (groups.get(gst) || 0) + total);
    return { ...l, total, valid };
  });
  let tax = 0;
  const breakdown = Array.from(groups, ([rate, base]) => {
    const value = Number.isSafeInteger(base * rate)
      ? Math.round((base * rate) / 10000)
      : NaN;
    tax += value;
    return { rate, base, value };
  });
  const hamali = amount(d.hamali || "0"),
    exact = subtotal + hamali + tax,
    total = d.rounding === "rupee" ? Math.round(exact / 100) * 100 : exact;
  const valid =
    lines.every((l) => l.valid) &&
    Number.isSafeInteger(total) &&
    !!d.date &&
    !!d.buyer.trim() &&
    /^[a-z0-9/-]{1,16}$/i.test(d.number);
  return {
    lines,
    qty,
    free,
    adjustment: total - exact,
    subtotal,
    breakdown,
    hamali,
    tax,
    total,
    valid,
    sgst: Math.floor(tax / 2),
    cgst: tax - Math.floor(tax / 2),
  };
}
