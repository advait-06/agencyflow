import { it, expect } from "vitest";
import { initial, calculate, type Draft } from "./invoice";
it("matches the reference calculation with loading charges outside tax", () => {
  const d = {
    buyer: "Sample",
    date: "2026-09-05",
    number: "200",
    address: "",
    gstin: "",
    mobile: "",
    memo: "",
    note: "",
    rounding: "rupee",
    hamali: "150",
    tax: "split",
    lines: [
      ["200", "45.25"],
      ["160", "136.20"],
      ["60", "180"],
      ["10", "2172"],
    ].map(([qty, rate], i) => ({
      id: String(i),
      label: "Sample",
      pack: "",
      hsn: "",
      mrp: "",
      qty,
      rate,
      discount: "",
      free: "",
      gst: "5",
    })),
  } satisfies Draft;
  expect(calculate(d)).toMatchObject({
    valid: true,
    qty: 430,
    subtotal: 6336200,
    sgst: 158405,
    cgst: 158405,
    total: 6668000,
  });
  d.rounding = "exact";
  expect(calculate(d).total).toBe(6668010);
  d.lines[0].discount = "99999";
  expect(calculate(d).valid).toBe(false);
});

it("uses each ordered product's GST and preserves zero-rated and free lines", () => {
  const draft = initial({
    order_number: "ORD-1",
    shop_name: "Example",
    items: ["0", "12.00", "18.00"].map((gst_rate, i) => ({
      id: String(i),
      product_name: "Pack",
      variant_name: i === 2 ? "Free · Box" : "Box",
      quantity: 1,
      unit_price: i === 2 ? "0.00" : "100.00",
      gst_rate,
    })),
  } as unknown as Parameters<typeof initial>[0]);
  expect(draft.lines.map((l) => l.gst)).toEqual(["0", "12.00", "18.00"]);
  expect(calculate(draft)).toMatchObject({ valid: true, total: 21200 });
});
