import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { ProductImage } from "./ProductImage";
import { formatINR } from "@/lib/format";
import type { CatalogProduct, CatalogVariant } from "@/lib/types";

/** Lowest individual unit price among orderable variants. Individual prices may be shown. */
function cheapestVariant(variants: CatalogVariant[]): CatalogVariant | undefined {
  return [...variants]
    .filter((variant) => variant.is_available)
    .sort((a, b) => Number(a.unit_price) - Number(b.unit_price))[0];
}

export function ProductCard({ product }: { product: CatalogProduct }) {
  const cheapest = cheapestVariant(product.variants);
  const image = product.image_url ?? cheapest?.image_url ?? null;

  return (
    <Link
      to={`/products/${product.id}`}
      className="group flex h-full flex-col rounded-lg border bg-card p-3 transition hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="aspect-square w-full overflow-hidden rounded-md bg-white">
        <ProductImage src={image} alt={product.name} className="h-full w-full" />
      </div>
      <div className="mt-3 flex flex-1 flex-col gap-1">
        {product.brand && <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{product.brand.name}</p>}
        <h3 className="line-clamp-2 text-sm font-semibold leading-snug group-hover:underline">{product.name}</h3>
        <p className="text-xs text-muted-foreground">Sold by {product.agency.name}</p>
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
          {cheapest ? (
            <p className="text-sm">
              <span className="text-xs text-muted-foreground">from </span>
              <span className="font-semibold text-price">{formatINR(cheapest.unit_price)}</span>
              <span className="text-xs text-muted-foreground"> per {cheapest.sell_as}</span>
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">No sizes available</p>
          )}
          {!product.is_available && <Badge variant="outline">Out of stock</Badge>}
        </div>
      </div>
    </Link>
  );
}
