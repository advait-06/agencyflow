import { Link, useParams } from "react-router-dom";
import { catalog } from "@/lib/catalog";
import { useCart } from "@/lib/cart";
import { toCartLine } from "@/lib/cartState";
import { useAsync } from "@/lib/useAsync";
import { ProductImage } from "@/components/shop/ProductImage";
import { VariantRow } from "@/components/shop/VariantRow";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/state/States";
import { Package } from "lucide-react";
import type { CatalogVariant } from "@/lib/types";

export default function ProductDetailPage() {
  const { id = "" } = useParams();
  const cart = useCart();
  const product = useAsync((signal) => catalog.product(id, signal), [id]);

  if (product.status === "loading") {
    return (
      <div role="status" aria-label="Loading product" className="grid gap-6 py-6 md:grid-cols-2">
        <Skeleton className="aspect-square w-full" />
        <div className="space-y-3">
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-24 w-full" />
        </div>
        <span className="sr-only">Loading product</span>
      </div>
    );
  }
  if (product.status === "error") {
    if (product.httpStatus === 404) {
      return (
        <EmptyState
          icon={Package}
          title="Product not available"
          description="This product may have been removed or is no longer sold."
          action={<Button asChild><Link to="/products">Browse products</Link></Button>}
        />
      );
    }
    return <ErrorState message={product.error} onRetry={product.retry} />;
  }

  const item = product.data;
  const variants: CatalogVariant[] = item.variants;

  function addVariant(variant: CatalogVariant, quantity: number) {
    cart.add(toCartLine(item, variant, quantity));
  }

  return (
    <div className="space-y-8 py-6">
      <nav aria-label="Breadcrumb" className="flex flex-wrap gap-1 text-sm text-muted-foreground">
        <Link to={`/agencies/${item.agency.slug}`} className="hover:underline">{item.agency.name}</Link>
        <span aria-hidden="true">/</span>
        <Link to={`/categories/${item.category.slug}`} className="hover:underline">{item.category.name}</Link>
        {item.subcategory && (
          <>
            <span aria-hidden="true">/</span>
            <Link to={`/categories/${item.category.slug}/${item.subcategory.slug}`} className="hover:underline">
              {item.subcategory.name}
            </Link>
          </>
        )}
      </nav>

      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:gap-10">
        <ProductImage src={item.image_url ?? variants[0]?.image_url} alt={item.name} className="aspect-square w-full rounded-xl border" />

        <div className="space-y-4">
          <div className="space-y-2">
            {item.brand && <p className="text-sm font-medium uppercase tracking-wide text-muted-foreground">{item.brand.name}</p>}
            <h1 className="text-2xl font-bold leading-tight md:text-3xl">{item.name}</h1>
            <p className="text-sm">
              Sold by{" "}
              <Link to={`/agencies/${item.agency.slug}`} className="font-medium text-primary hover:underline">
                {item.agency.name}
              </Link>
            </p>
            {!item.is_available && <Badge variant="outline">Currently out of stock</Badge>}
          </div>

          {item.description && <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{item.description}</p>}
        </div>
      </div>

      <section aria-labelledby="sizes-heading" className="space-y-4">
        <div>
          <h2 id="sizes-heading" className="text-xl font-bold">Choose a wholesale size</h2>
          <p className="text-sm text-muted-foreground">
            You order in complete selling units, such as a box or a tin. Each price is per unit.
          </p>
        </div>
        {variants.length === 0 ? (
          <EmptyState title="No sizes available" description="This product has no orderable sizes right now." />
        ) : (
          <ul className="space-y-3">
            {variants.map((variant) => (
              <VariantRow key={variant.id} product={item} variant={variant} onAdd={(quantity) => addVariant(variant, quantity)} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
