import {describe,estimate} from "@/lib/offers"
import { useStore } from "@/lib/store";
import { Link } from "react-router-dom";
import { ShoppingCart } from "lucide-react";
import { useCart } from "@/lib/cart";
import { groupByAgency, type CartSummary } from "@/lib/cartState";
import { countText, formatINR, unitsText } from "@/lib/format";
import type { CartLine } from "@/lib/types";
import { QuantityStepper } from "@/components/shop/QuantityStepper";
import { ProductImage } from "@/components/shop/ProductImage";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/state/States";

export default function CartPage() {
  const { lines, summary, setQuantity, remove } = useCart();

  if (lines.length === 0) {
    return (
      <div className="py-8">
        <EmptyState
          icon={ShoppingCart}
          title="Your cart is empty"
          description="Browse agencies and add complete selling units to your cart."
          action={<Button asChild><Link to="/products">Browse products</Link></Button>}
        />
      </div>
    );
  }

  const groups = groupByAgency(lines);

  return (
    <div className="grid gap-6 py-6 md:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">Your cart</h1>
        {groups.map((group) => (
          <section key={group.agencyId} aria-labelledby={`agency-${group.agencyId}`} className="space-y-2">
            <h2 id={`agency-${group.agencyId}`} className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              From{" "}
              <Link to={`/agencies/${group.agencySlug}`} className="text-foreground hover:underline">
                {group.agencyName}
              </Link>
            </h2>
            <ul className="divide-y rounded-lg border bg-card">
              {group.lines.map((line) => (
                <CartLineRow
                  key={line.variantId}
                  line={line}
                  onQuantity={(quantity) => setQuantity(line.variantId, quantity)}
                  onRemove={() => remove(line.variantId)}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>

      <CartSummaryCard summary={summary} />
    </div>
  );
}

function CartLineRow({ line, onQuantity, onRemove }: { line: CartLine; onQuantity: (quantity: number) => void; onRemove: () => void }) {
  const label = `${line.productName} ${line.variantName}{line.offer&&<small className="block text-emerald-700">{describe(line.offer)}{line.quantity>=line.offer.buy?" · Applied":""}</small>}`;
  return (
    <li className="flex gap-3 p-3 sm:gap-4 sm:p-4">
      <ProductImage src={line.imageUrl} alt={line.productName} className="h-16 w-16 shrink-0 rounded-md sm:h-20 sm:w-20" />
      <div className="min-w-0 flex-1 space-y-1">
        <Link to={`/products/${line.productId}`} className="line-clamp-2 font-medium hover:underline">
          {line.productName}
        </Link>
        {line.brandName && <p className="text-xs text-muted-foreground">{line.brandName}</p>}
        <p className="text-sm">
          {line.variantName}{line.offer&&<small className="block text-emerald-700">{describe(line.offer)}{line.quantity>=line.offer.buy?" · Applied":""}</small>} <span className="text-muted-foreground">· {line.packContents}</span>
        </p>
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-price">{formatINR(line.unitPrice)}</span> per {line.sellAs}
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <QuantityStepper max={line.stock} value={line.quantity} onChange={onQuantity} label={label} />
          <span className="text-sm text-muted-foreground">{unitsText(line.quantity, line.sellAs)}</span>
          <Button variant="link" size="sm" className="px-0" aria-label={`Remove ${label}`} onClick={onRemove}>
            Remove
          </Button>
        </div>
      </div>
    </li>
  );
}


function CartSummaryCard({ summary }: { summary: CartSummary }) {
  const { config } = useStore();
  const { lines } = useCart();
  const sellers=Array.from(new Map(lines.filter(l=>l.seller).map(l=>[l.seller!.slug,l.seller!])).values())
  if(config?.sellers&&lines.some(l=>!l.seller))return <aside className="rounded-lg border p-4">Your cart contains older items. Remove and re-add them to confirm seller and stock.</aside>
  return (
    <aside aria-label="Order summary" className="h-fit rounded-lg border bg-card p-4 md:sticky md:top-40">
      <h2 className="font-semibold">Order summary</h2>
      <dl className="mt-3 space-y-2 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Products</dt>
          <dd className="font-medium">{countText(summary.lineCount, "item")}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Wholesale units</dt>
          <dd className="font-medium">{summary.totalUnits}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">From</dt>
          <dd className="font-medium">{countText(summary.agencyCount, "agency", "agencies")}</dd>
        </div>
        {config?.show_order_total && <div className="flex justify-between gap-2 font-bold">
          <dt>Estimated total</dt>
          <dd>{formatINR(lines.reduce(estimate,0) / 100)}</dd>
        </div>}
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">
        Quantities are complete selling units. Your shop name and mobile number are needed on the next step.
      </p>
      {sellers.length?<div className="mt-4 space-y-3">
 <p className="text-sm font-semibold">Separate checkout and invoice for each seller</p>
 {sellers.map(s=><Button key={s.slug} asChild variant="cta" className="w-full"><Link to={"/checkout?seller="+s.slug}>Checkout · {s.name}</Link></Button>)}
 </div>:<Button asChild variant="cta" className="mt-4 w-full">
        <Link to="/checkout">Continue to checkout</Link>
      </Button>}
    </aside>
  );
}
