import { Link } from "react-router-dom";
import { countText } from "@/lib/format";
import type { CatalogAgency } from "@/lib/types";

export function AgencyCard({ agency }: { agency: CatalogAgency }) {
  return (
    <Link
      to={`/agencies/${agency.slug}`}
      className="flex items-center gap-4 rounded-lg border bg-card p-4 transition hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {agency.logo_url ? (
        <img src={agency.logo_url} alt="" className="h-14 w-14 shrink-0 rounded-md bg-white object-contain" loading="lazy" />
      ) : (
        <div aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-header-2 text-lg font-bold text-white">
          {agency.name.charAt(0).toUpperCase()}
        </div>
      )}
      <div className="min-w-0">
        <h3 className="truncate font-semibold">{agency.name}</h3>
        <p className="line-clamp-2 text-sm text-muted-foreground">{agency.description ?? "Wholesale products"}</p>
        <p className="mt-1 text-xs font-medium text-muted-foreground">{countText(agency.product_count, "product")}</p>
      </div>
    </Link>
  );
}
