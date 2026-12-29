import type { CartLine } from "./types";
export type Offer = {
  buy: number;
  percent?: number;
  gift?: string;
  free?: number;
  label?: string;
};
export const describe = (o: Offer) =>
  o.percent
    ? "Buy " + o.buy + " or more · " + o.percent + "% off each"
    : "Buy " + o.buy + " · Get " + o.free + " × " + o.label + " free";
export function estimate(sum: number, line: CartLine) {
  const o = line.offer;
  const percent = o?.percent && line.quantity >= o.buy ? o.percent : 0;
  return (
    sum +
    Math.round(
      (Math.round(Number(line.unitPrice) * 100) * (100 - percent)) / 100,
    ) *
      line.quantity
  );
}
