import { useState } from "react";
import { useCart } from "@/lib/cart";
import { MAX_QUANTITY, toCartLine } from "@/lib/cartState";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { ProductImage } from "./ProductImage";
import { formatINR } from "@/lib/format";
import type { CatalogProduct, CatalogVariant } from "@/lib/types";

/** Lowest individual unit price among orderable variants. Individual prices may be shown. */
function cheapestVariant(
  variants: CatalogVariant[],
): CatalogVariant | undefined {
  return [...variants]
    .filter((variant) => variant.is_available)
    .sort((a, b) => Number(a.unit_price) - Number(b.unit_price))[0];
}

export function ProductCard({ product }: { product: CatalogProduct }) {
  const cheapest = cheapestVariant(product.variants);
  const cart = useCart();
  const [choice, setChoice] = useState("");
  const available = product.variants.filter((v) => v.is_available);
  const selected = available.find((v) => v.id === choice) ?? cheapest;
  const image = selected?.image_url ?? product.image_url;
  const quantity =
    cart.lines.find((line) => line.variantId === selected?.id)?.quantity ?? 0;

  return (
    <article className="flex h-full flex-col rounded-xl border bg-card p-3 transition hover:shadow-md">
      <Link
        to={`/products/${product.id}`}
        className="group flex flex-1 flex-col rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="aspect-square w-full overflow-hidden rounded-md bg-white">
          <ProductImage
            src={image}
            alt={product.name}
            className="h-full w-full"
          />
        </div>
        <div className="mt-3 flex flex-1 flex-col gap-1">
          {product.brand && (
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {product.brand.name}
            </p>
          )}
          <h3 className="line-clamp-2 text-sm font-semibold leading-snug group-hover:underline">
            {product.name}
          </h3>
          <p className="text-xs text-muted-foreground">
            Sold by {product.agency.name}
          </p>
          <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
            {selected ? (
              <p className="text-sm">
                <span className="font-semibold text-price">
                  {formatINR(selected.unit_price)}
                </span>
                <span className="text-xs text-muted-foreground">
                  {" "}
                  per {selected.sell_as}
                </span>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                No sizes available
              </p>
            )}
            {!product.is_available && (
              <Badge variant="outline">Out of stock</Badge>
            )}
          </div>
        </div>
      </Link>
      {selected && product.is_available && (
        <div className="mt-3 space-y-2">
          {available.length > 1 ? (
            <select
              aria-label={`Pack for ${product.name}`}
              className="h-9 w-full min-w-0 rounded-md border bg-white px-1 text-xs"
              value={selected.id}
              onChange={(e) => setChoice(e.target.value)}
            >
              {available.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} · {v.pack_contents}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-xs text-muted-foreground">
              {selected.pack_contents}
            </p>
          )}
          {quantity === 0 ? (
            <button
              className="h-10 w-full rounded-lg border border-green-700 bg-green-50 text-sm font-bold text-green-800 hover:bg-green-100"
              aria-label={`Add ${product.name} ${selected.name} to cart`}
              onClick={() => cart.add(toCartLine(product, selected, 1))}
            >
              + Add
            </button>
          ) : (
            <div className="flex h-10 items-center justify-between rounded-lg bg-green-700 font-bold text-white">
              <button
                className="h-full w-10"
                aria-label={`Remove one ${product.name} ${selected.name}`}
                onClick={() =>
                  quantity === 1
                    ? cart.remove(selected.id)
                    : cart.setQuantity(selected.id, quantity - 1)
                }
              >
                −
              </button>
              <output>{quantity}</output>
              <button
                className="h-full w-10 disabled:opacity-40"
                disabled={quantity >= Math.min(selected.stock??MAX_QUANTITY,MAX_QUANTITY)}
                aria-label={`Add one ${product.name} ${selected.name}`}
                onClick={() => cart.setQuantity(selected.id, quantity + 1)}
              >
                +
              </button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
