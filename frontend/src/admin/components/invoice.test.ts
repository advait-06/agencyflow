import { it, expect } from "vitest";
import { calculate, type Draft } from "./invoice";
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
