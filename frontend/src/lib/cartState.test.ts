import { describe, expect, it } from "vitest";
import {
  cartReducer,
  clampQuantity,
  groupByAgency,
  MAX_QUANTITY,
  parseStoredCart,
  summarize,
  toCartLine,
} from "./cartState";
import { PRODUCTS } from "@/test/apiMock";
import type { CartLine } from "./types";

const [kisanProduct, saffolaProduct] = PRODUCTS;

function line(overrides: Partial<CartLine> = {}): CartLine {
  return {
    variantId: "v-1",
    productId: "p-1",
    productName: "Sunflower Oil",
    brandName: "Kisan Gold",
    agencyId: "ag-1",
    agencyName: "Kisan Oils",
    agencySlug: "kisan-oils",
    variantName: "1 L pouch",
    sellAs: "Box",
    packContents: "12 × 1 L pouches",
    unitPrice: "1200.00",
    imageUrl: null,
    quantity: 1,
    ...overrides,
  };
}

describe("quantities", () => {
  it("keeps quantities as whole units between 1 and 999", () => {
    expect(clampQuantity(0)).toBe(1);
    expect(clampQuantity(-4)).toBe(1);
    expect(clampQuantity(3.7)).toBe(3);
    expect(clampQuantity(5000)).toBe(MAX_QUANTITY);
    expect(clampQuantity(Number.NaN)).toBe(1);
  });
});

describe("cart reducer", () => {
  it("adds a new variant and increases quantity for a repeat", () => {
    let lines = cartReducer([], { type: "add", line: line({ quantity: 2 }) });
    lines = cartReducer(lines, { type: "add", line: line({ quantity: 3 }) });
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(5);
  });

  it("sets and removes lines and clears the cart", () => {
    let lines = cartReducer([], { type: "add", line: line() });
    lines = cartReducer(lines, { type: "set", variantId: "v-1", quantity: 9 });
    expect(lines[0].quantity).toBe(9);
    lines = cartReducer(lines, { type: "remove", variantId: "v-1" });
    expect(lines).toEqual([]);
    lines = cartReducer([line()], { type: "clear" });
    expect(lines).toEqual([]);
  });
});

describe("summary and grouping", () => {
  it("counts items, units and agencies, and has no money fields", () => {
    const lines = [
      line({ quantity: 5 }),
      line({ variantId: "v-2", quantity: 1 }),
      line({ variantId: "v-3", agencyId: "ag-2", agencyName: "Saffola House", agencySlug: "saffola-house", quantity: 1 }),
    ];
    const summary = summarize(lines);
    expect(summary).toEqual({ lineCount: 3, totalUnits: 7, agencyCount: 2 });
    expect(Object.keys(summary).some((key) => /price|amount|total|value|gst|payable/i.test(key) && key !== "totalUnits")).toBe(false);
  });

  it("groups lines under the agency that sells them", () => {
    const groups = groupByAgency([
      line(),
      line({ variantId: "v-3", agencyId: "ag-2", agencyName: "Saffola House", agencySlug: "saffola-house" }),
      line({ variantId: "v-2" }),
    ]);
    expect(groups.map((g) => [g.agencyName, g.lines.length])).toEqual([
      ["Kisan Oils", 2],
      ["Saffola House", 1],
    ]);
  });
});

describe("building lines from the catalogue", () => {
  it("copies the product, variant and agency fields the cart needs", () => {
    const built = toCartLine(kisanProduct, kisanProduct.variants[1], 4);
    expect(built).toMatchObject({
      variantId: "v-2",
      productName: "Sunflower Oil",
      agencyName: "Kisan Oils",
      variantName: "5 L jar",
      sellAs: "Box",
      unitPrice: "2100.00",
      quantity: 4,
    });
  });

  it("keeps two products with the same name apart by variant and agency", () => {
    const a = toCartLine(kisanProduct, kisanProduct.variants[0], 1);
    const b = toCartLine(saffolaProduct, saffolaProduct.variants[0], 1);
    expect(a.productName).toBe(b.productName);
    expect(a.variantId).not.toBe(b.variantId);
    expect(a.agencyId).not.toBe(b.agencyId);
  });
});

describe("saved cart", () => {
  it("restores valid lines and silently drops malformed ones", () => {
    const valid = line();
    const raw = JSON.stringify([valid, { variantId: "bad" }, "junk", { ...valid, variantId: "v-1", quantity: 0 }]);
    expect(parseStoredCart(raw)).toEqual([valid]);
  });

  it("returns an empty cart for missing or corrupt storage", () => {
    expect(parseStoredCart(null)).toEqual([]);
    expect(parseStoredCart("{not json")).toEqual([]);
    expect(parseStoredCart(JSON.stringify({ lines: [] }))).toEqual([]);
  });

  it("removes duplicate variants that would double-count", () => {
    const raw = JSON.stringify([line(), line({ quantity: 4 })]);
    expect(parseStoredCart(raw)).toHaveLength(1);
  });
});
