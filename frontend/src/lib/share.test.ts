import { describe, expect, it } from "vitest";
import { buildOrderShareMessage, buildWhatsAppUrl } from "./share";
import type { OrderConfirmation } from "./types";

const order: OrderConfirmation = {
  order_number: "ORD-000042",
  status: "pending",
  created_at: "2026-12-26T10:00:00Z",
  shop_name: "Sharma General Stores",
  item_count: 2,
  total_units: 6,
  items: [
    { product_name: "Sunflower Oil", brand_name: null, agency_name: "Kisan Oils", variant_name: "5 L jar", sell_as: "Box", pack_contents: "4 × 5 L jars", quantity: 5 },
    { product_name: "Sunflower Oil", brand_name: null, agency_name: "Saffola House", variant_name: "1 L bottle", sell_as: "Box", pack_contents: "12 × 1 L bottles", quantity: 1 },
  ],
};

describe("WhatsApp sharing", () => {
  it("builds a click-to-chat link with a pre-filled quantity message", () => {
    const url = buildWhatsAppUrl("+91 98765 43210", buildOrderShareMessage(order));
    expect(url.startsWith("https://wa.me/919876543210?text=")).toBe(true);
    const text = decodeURIComponent(url.split("?text=")[1]);
    expect(text).toContain("New order ORD-000042 from Sharma General Stores");
    expect(text).toContain("5 Boxes");
    expect(text).toContain("6 units in total");
  });

  it("never includes prices or totals in the message", () => {
    const text = buildOrderShareMessage(order);
    expect(text).not.toMatch(/₹|Rs\.?|price|amount|gst|payable|subtotal|grand/i);
  });
});
