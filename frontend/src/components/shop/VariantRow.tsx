import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProductImage } from "./ProductImage";
import { QuantityStepper } from "./QuantityStepper";
import { formatINR, unitsText } from "@/lib/format";
import type { CatalogProductDetail, CatalogVariant } from "@/lib/types";

/** One wholesale selling option. Quantity is always a count of complete units. */
export function VariantRow({
  product,
  variant,
  onAdd,
}: {
  product: CatalogProductDetail;
  variant: CatalogVariant;
  onAdd: (quantity: number) => void;
}) {
  const [quantity, setQuantity] = useState(1);
  const [addedQuantity, setAddedQuantity] = useState<number | null>(null);
  const orderable = product.is_available && variant.is_available;

  return (
    <li className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-center">
      <ProductImage
        src={variant.image_url ?? product.image_url}
        alt={`${product.name}, ${variant.name}`}
        className="hidden h-20 w-20 shrink-0 rounded-md sm:block"
      />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">{variant.name}</h3>
          <Badge variant="secondary">Sold as {variant.sell_as}</Badge>
          {!orderable && <Badge variant="outline">Out of stock</Badge>}
        </div>
        <p className="text-sm text-muted-foreground">{variant.pack_contents}</p>
        <p className="text-sm">
          <span className="font-semibold text-price">{formatINR(variant.unit_price)}</span>{" "}
          <span className="text-muted-foreground">per {variant.sell_as}</span>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
        <QuantityStepper value={quantity} onChange={setQuantity} label={variant.name} disabled={!orderable} />
        <Button
          variant="cta"
          disabled={!orderable}
          onClick={() => {
            onAdd(quantity);
            setAddedQuantity(quantity);
          }}
        >
          Add to cart
        </Button>
      </div>
      <p role="status" aria-live="polite" className="text-sm font-medium text-success sm:basis-full">
        {addedQuantity !== null && `Added ${unitsText(addedQuantity, variant.sell_as)} of ${variant.name} to your cart.`}
      </p>
    </li>
  );
}
