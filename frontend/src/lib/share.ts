import { pluralizeUnit } from "./format";
import type { OrderConfirmation } from "./types";

/** Quantities only. Prices and totals are never part of a shared order message. */
export function buildOrderShareMessage(order: OrderConfirmation): string {
  const lines = order.items.map(
    (item) =>
      `- ${item.product_name} (${item.agency_name}), ${item.variant_name}: ${item.quantity} ${pluralizeUnit(item.sell_as, item.quantity)}`,
  );
  return [
    `New order ${order.order_number} from ${order.shop_name}`,
    ...lines,
    `${order.item_count} items, ${order.total_units} units in total`,
  ].join("\n");
}

/** WhatsApp click-to-chat link. The customer still presses Send. */
export function buildWhatsAppUrl(number: string, message: string): string {
  return `https://wa.me/${number.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
}
