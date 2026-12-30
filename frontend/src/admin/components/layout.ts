export const columns = {
  label: "Particular",
  hsn: "HSN",
  pack: "Pack",
  gst: "GST %",
  mrp: "MRP",
  qty: "Qty",
  free: "Free",
  discount: "Disc.",
  rate: "Rate",
  total: "Amount",
};
export type Key = keyof typeof columns;
export const required: Key[] = ["label", "qty", "rate", "total"];
export type Layout = {
  title: string;
  paper: "a4" | "letter" | "a5";
  font: "times" | "helvetica";
  align: "left" | "center" | "right";
  color: string;
  grid: boolean;
  order: Key[];
  labels: typeof columns;
  buyer: string;
  charge: string;
  signature: string;
  terms: string;
};
export function standard(): Layout {
  return {
    title: "TAX INVOICE",
    paper: "a4",
    font: "helvetica",
    align: "center",
    color: "#165848",
    grid: true,
    order: Object.keys(columns) as Key[],
    labels: { ...columns },
    buyer: "Bill to",
    charge: "Hamali",
    signature: "Authorised signatory",
    terms: "",
  };
}
export const identityLabels = {
  shop: "Business name",
  address: "Business address",
  phone: "Phone / UPI",
  email: "Email",
  gstin: "GSTIN",
  licence: "Licence",
  jurisdiction: "Jurisdiction",
  bank: "Bank",
  account: "Account number",
  ifsc: "IFSC",
};
const patterns: Record<Key, RegExp> = {
  label: /\b(particulars?|description|items?|product(?: name)?|goods)\b/i,
  hsn: /\bhsn\b/i,
  pack: /\b(pack(?:ing)?|units?|size)\b/i,
  gst: /\bgst\b/i,
  mrp: /\bmrp\b/i,
  qty: /\b(qty|quantity|pcs|nos)\b/i,
  free: /\bfree\b/i,
  discount: /\b(disc|discount)\b/i,
  rate: /\b(rate|price)\b/i,
  total: /\b(amount|value|total)\b/i,
};
export function infer(text: string, ratio: number) {
  const layout = standard();
  layout.paper = ratio > 0.74 ? "letter" : "a4";
  const title = text.match(
    /\b(tax invoice|retail invoice|sales invoice|bill of supply|cash memo|invoice)\b/i,
  );
  if (title) layout.title = title[0].toUpperCase();
  if (/\bconsignee\b/i.test(text)) layout.buyer = "Consignee";
  if (/\bfreight\b/i.test(text)) layout.charge = "Freight";
  const candidates = text
    .split("\n")
    .flatMap((line, i, arr) => [line, arr.slice(i, i + 2).join(" ")]);
  let best: Key[] = [];
  for (const line of candidates) {
    const keys = (Object.keys(patterns) as Key[])
      .filter((k) => patterns[k].test(line))
      .sort((a, b) => line.search(patterns[a]) - line.search(patterns[b]));
    if (keys.length > best.length) best = keys;
  }
  if (best.length >= 3)
    layout.order = [...best, ...required.filter((k) => !best.includes(k))];
  return { layout, matched: best.length };
}
