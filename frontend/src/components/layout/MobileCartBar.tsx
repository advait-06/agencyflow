import { Link, useLocation } from "react-router-dom";
import { useCart } from "@/lib/cart";
import { countText, unitsText } from "@/lib/format";

/** Sticky cart summary for phones. Counts only: no money is shown. */
export function MobileCartBar() {
  const { summary } = useCart();
  const location = useLocation();
  if (summary.lineCount === 0 || location.pathname === "/cart" || location.pathname === "/checkout") return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-header p-3 text-white shadow-lg md:hidden">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 text-sm">
          <p className="font-semibold">
            {countText(summary.lineCount, "item")} · {unitsText(summary.totalUnits, "unit")}
          </p>
          <p className="text-xs text-white/70">
            {countText(summary.agencyCount, "agency", "agencies")}
          </p>
        </div>
        <Link to="/cart" className="shrink-0 rounded-md bg-cta px-4 py-2 text-sm font-semibold text-cta-ink">
          View cart
        </Link>
      </div>
    </div>
  );
}
