import type { CartLine, CatalogProduct, CatalogVariant } from "./types";

export const MAX_QUANTITY = 999;

export function clampQuantity(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_QUANTITY, Math.max(1, Math.trunc(value)));
}

/** Builds a cart line from the product and variant the customer chose. */
export function toCartLine(product: CatalogProduct, variant: CatalogVariant, quantity: number): CartLine {
  return {
    seller:product.seller,variantId: variant.id,stock:variant.stock,offer:variant.offer,
    productId: product.id,
    productName: product.name,
    brandName: product.brand?.name ?? null,
    agencyId: product.agency.id,
    agencyName: product.agency.name,
    agencySlug: product.agency.slug,
    variantName: variant.name,
    sellAs: variant.sell_as,
    packContents: variant.pack_contents,
    unitPrice: variant.unit_price,
    imageUrl: variant.image_url ?? product.image_url,
    quantity: clampQuantity(quantity),
  };
}

export type CartAction =
  | { type: "add"; line: CartLine }
  | { type: "set"; variantId: string; quantity: number }
  | { type: "remove"; variantId: string }
  | { type: "clear" };

export function cartReducer(lines: CartLine[], action: CartAction): CartLine[] {
  switch (action.type) {
    case "add": {
      const existing = lines.find((line) => line.variantId === action.line.variantId);
      if (!existing) return [...lines, { ...action.line, quantity: clampQuantity(action.line.quantity) }];
      return lines.map((line) =>
        line.variantId === action.line.variantId
          ? { ...action.line, quantity: Math.min(action.line.stock??MAX_QUANTITY,clampQuantity(line.quantity + action.line.quantity)) }
          : line,
      );
    }
    case "set":
      return lines.map((line) =>
        line.variantId === action.variantId ? { ...line, quantity: clampQuantity(action.quantity) } : line,
      );
    case "remove":
      return lines.filter((line) => line.variantId !== action.variantId);
    case "clear":
      return [];
  }
}

/**
 * Counts only. There is deliberately no money field here: the storefront never
 * shows a subtotal, total, GST or payable amount.
 */
export interface CartSummary {
  lineCount: number;
  totalUnits: number;
  agencyCount: number;
}

export function summarize(lines: CartLine[]): CartSummary {
  return {
    lineCount: lines.length,
    totalUnits: lines.reduce((sum, line) => sum + line.quantity, 0),
    agencyCount: new Set(lines.map((line) => line.agencyId)).size,
  };
}

export interface AgencyGroup {
  agencyId: string;
  agencyName: string;
  agencySlug: string;
  lines: CartLine[];
}

export function groupByAgency(lines: CartLine[]): AgencyGroup[] {
  const groups = new Map<string, AgencyGroup>();
  for (const line of lines) {
    const group = groups.get(line.agencyId) ?? {
      agencyId: line.agencyId,
      agencyName: line.agencyName,
      agencySlug: line.agencySlug,
      lines: [],
    };
    group.lines.push(line);
    groups.set(line.agencyId, group);
  }
  return [...groups.values()];
}

const isString = (value: unknown): value is string => typeof value === "string";

function isCartLine(value: unknown): value is CartLine {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    isString(v.variantId) &&
    isString(v.productId) &&
    isString(v.productName) &&
    isString(v.agencyId) &&
    isString(v.agencyName) &&
    isString(v.agencySlug) &&
    isString(v.variantName) &&
    isString(v.sellAs) &&
    isString(v.packContents) &&
    isString(v.unitPrice) &&
    typeof v.quantity === "number" &&
    Number.isInteger(v.quantity) &&
    v.quantity >= 1 &&
    v.quantity <= MAX_QUANTITY
  );
}

/** Reads the saved cart. Anything malformed is dropped rather than crashing the page. */
export function parseStoredCart(raw: string | null): CartLine[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed.filter(isCartLine).filter((line) => {
      if (seen.has(line.variantId)) return false;
      seen.add(line.variantId);
      return true;
    });
  } catch {
    return [];
  }
}
