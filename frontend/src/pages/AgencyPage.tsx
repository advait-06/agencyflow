import { Link, useParams } from "react-router-dom";
import { catalog } from "@/lib/catalog";
import { useAsync } from "@/lib/useAsync";
import { countText } from "@/lib/format";
import { ProductBrowser } from "@/components/shop/ProductBrowser";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/state/States";
import { Store } from "lucide-react";

export default function AgencyPage() {
  const { slug = "" } = useParams();
  const agency = useAsync((signal) => catalog.agency(slug, signal), [slug]);

  if (agency.status === "loading") {
    return (
      <div role="status" aria-label="Loading agency" className="space-y-4 py-6">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
        <span className="sr-only">Loading agency</span>
      </div>
    );
  }
  if (agency.status === "error") {
    if (agency.httpStatus === 404) {
      return (
        <EmptyState
          icon={Store}
          title="Agency not found"
          description="This agency may have been removed or is not taking orders right now."
          action={<Button asChild><Link to="/">Back to the marketplace</Link></Button>}
        />
      );
    }
    return <ErrorState message={agency.error} onRetry={agency.retry} />;
  }

  const detail = agency.data;
  return (
    <div className="space-y-8 py-6">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link to="/" className="hover:underline">Home</Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{detail.name}</span>
      </nav>

      <header className="flex flex-col gap-4 rounded-xl border bg-card p-5 sm:flex-row sm:items-center md:p-8">
        {detail.logo_url ? (
          <img src={detail.logo_url} alt={`${detail.name} logo`} className="h-20 w-20 shrink-0 rounded-md bg-white object-contain" />
        ) : (
          <div aria-hidden="true" className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md bg-header-2 text-2xl font-bold text-white">
            {detail.name.charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0">
          <h1 className="text-2xl font-bold md:text-3xl">{detail.name}</h1>
          {detail.description && <p className="mt-1 text-muted-foreground">{detail.description}</p>}
          <p className="mt-2 text-sm font-medium">{countText(detail.product_count, "product")}</p>
        </div>
      </header>

      {detail.brands.length > 0 && (
        <section aria-labelledby="agency-brands" className="space-y-2">
          <h2 id="agency-brands" className="text-lg font-semibold">Brands</h2>
          <ul className="flex flex-wrap gap-2">
            {detail.brands.map((brand) => (
              <li key={brand.id}>
                <Button asChild variant="outline" size="sm">
                  <Link to={`/agencies/${detail.slug}?brand=${brand.id}`}>
                    {brand.name} <span className="text-muted-foreground">({brand.product_count})</span>
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {detail.categories.length > 0 && (
        <section aria-labelledby="agency-categories" className="space-y-2">
          <h2 id="agency-categories" className="text-lg font-semibold">Categories</h2>
          <ul className="flex flex-wrap gap-2 text-sm">
            {detail.categories.map((category) => (
              <li key={category.id}>
                <Link to={`/categories/${category.slug}`} className="rounded-full border px-3 py-1 hover:bg-secondary">
                  {category.name} <span className="text-muted-foreground">({category.product_count})</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="space-y-4">
        <h2 className="text-xl font-bold">Products from {detail.name}</h2>
        <ProductBrowser
          scope={{ agencySlug: detail.slug }}
          emptyTitle={`No products from ${detail.name} yet`}
          emptyDescription="Products will appear here once they are listed by this agency."
        />
      </div>
    </div>
  );
}
