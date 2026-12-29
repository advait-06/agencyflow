const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Formats one unit price, e.g. "1200.00" -> "₹1,200.00". Used only for individual variant prices. */
export function formatINR(amount: string | number): string {
  const value = typeof amount === "string" ? Number(amount) : amount;
  return Number.isFinite(value) ? rupees.format(value) : "—";
}

/** Mirrors the backend rule: a 10-digit Indian mobile starting 6 to 9, with optional +91 or 0. */
export function normalizeMobile(raw: string): string | null {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** "Box" -> "Box" for one, "Boxes" for many. Units are always counted in whole selling units. */
export function pluralizeUnit(unit: string, count: number): string {
  if (count === 1) return unit;
  if (/(s|x|ch|sh)$/i.test(unit)) return `${unit}es`;
  return `${unit}s`;
}

export function unitsText(count: number, unit: string): string {
  return `${count} ${pluralizeUnit(unit, count)}`;
}

export function countText(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}
