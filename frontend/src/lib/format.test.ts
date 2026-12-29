import { describe, expect, it } from "vitest";
import { countText, formatINR, normalizeMobile, pluralizeUnit, unitsText } from "./format";

describe("formatINR", () => {
  it("formats individual unit prices in rupees with two decimals", () => {
    expect(formatINR("1200.00")).toBe("₹1,200.00");
    expect(formatINR("3900")).toBe("₹3,900.00");
    expect(formatINR("12.5")).toBe("₹12.50");
  });

  it("shows a dash rather than NaN for bad input", () => {
    expect(formatINR("abc")).toBe("—");
  });
});

describe("normalizeMobile", () => {
  it.each([
    ["9876543210", "9876543210"],
    ["98765 43210", "9876543210"],
    ["+91 98765-43210", "9876543210"],
    ["09876543210", "9876543210"],
  ])("accepts %s", (input, expected) => {
    expect(normalizeMobile(input)).toBe(expected);
  });

  it.each(["12345", "5876543210", "98765432101", "abcdefghij", ""])("rejects %s", (input) => {
    expect(normalizeMobile(input)).toBeNull();
  });
});

describe("unit wording", () => {
  it("pluralises selling units without inventing words", () => {
    expect(pluralizeUnit("Box", 1)).toBe("Box");
    expect(pluralizeUnit("Box", 5)).toBe("Boxes");
    expect(pluralizeUnit("Tin", 2)).toBe("Tins");
    expect(pluralizeUnit("Bag", 3)).toBe("Bags");
    expect(unitsText(4, "Carton")).toBe("4 Cartons");
    expect(countText(1, "product")).toBe("1 product");
    expect(countText(3, "product")).toBe("3 products");
  });
});
