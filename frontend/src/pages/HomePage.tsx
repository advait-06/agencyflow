import { Link } from "react-router-dom";
import { catalog } from "@/lib/catalog";
import { useAsync } from "@/lib/useAsync";
import { useStore } from "@/lib/store";
import { SearchBox } from "@/components/layout/SiteHeader";
import { AgencyCard } from "@/components/shop/AgencyCard";
import { CategoryTile } from "@/components/shop/CategoryTile";
import { ProductCard } from "@/components/shop/ProductCard";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState, LoadingGrid } from "@/components/state/States";
import type { ReactNode } from "react";

function Section({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} className="text-xl font-bold">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export default function HomePage() {
  const store = useStore();
  const agencies = useAsync((signal) => catalog.agencies(signal), []);
  const featured = useAsync((signal) => catalog.products({ featured: true, limit: 8 }, signal), []);
  const recent = useAsync((signal) => catalog.products({ sort: "newest", limit: 8 }, signal), []);
  const brands = useAsync((signal) => catalog.brands(undefined, signal), []);

  return (
    <div className="space-y-12 py-6">
      <section className="rounded-xl bg-header-2 p-6 text-white md:p-10">
        <h1 className="text-2xl font-bold md:text-4xl">
          Wholesale ordering{store.config ? ` for ${store.config.store_name}` : ""}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-white/80 md:text-base">
          Browse every agency in one place. Order in complete selling units such as boxes and tins, add products from several agencies to one cart, and place a single order.
        </p>
        <SearchBox className="mt-6 max-w-2xl" />
      </section>

      <Section
        id="agencies-heading"
        title="Shop by agency"
        action={agencies.status === "success" && agencies.data.length > 0 ? <Link to="/products" className="text-sm font-medium text-primary hover:underline">All products</Link> : undefined}
      >
        {agencies.status === "loading" && <AgencyGridSkeleton />}
        {agencies.status === "error" && <ErrorState message={agencies.error} onRetry={agencies.retry} />}
        {agencies.status === "success" && agencies.data.length === 0 && (
          <EmptyState title="No agencies yet" description="Agencies will appear here as they are added." />
        )}
        {agencies.status === "success" && agencies.data.length > 0 && (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {agencies.data.map((agency) => (
              <li key={agency.id}>
                <AgencyCard agency={agency} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="categories-heading" title="Shop by category">
        {store.categoriesLoading && <AgencyGridSkeleton />}
        {!store.categoriesLoading && store.categoriesError && <ErrorState message={store.categoriesError} onRetry={store.retryCategories} />}
        {!store.categoriesLoading && !store.categoriesError && store.categories.length === 0 && (
          <EmptyState title="No categories yet" description="Categories appear here once products are listed in them." />
        )}
        {!store.categoriesLoading && store.categories.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {store.categories.map((category) => (
              <li key={category.id}>
                <CategoryTile category={category} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="featured-heading" title="Featured products">
        {featured.status === "loading" && <LoadingGrid count={4} label="Loading featured products" />}
        {featured.status === "error" && <ErrorState message={featured.error} onRetry={featured.retry} />}
        {featured.status === "success" && featured.data.items.length === 0 && (
          <EmptyState title="No featured products" description="Products marked as featured will appear here." />
        )}
        {featured.status === "success" && featured.data.items.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {featured.data.items.map((product) => (
              <li key={product.id}>
                <ProductCard product={product} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        id="recent-heading"
        title="Recently added"
        action={<Link to="/products?sort=newest" className="text-sm font-medium text-primary hover:underline">See all</Link>}
      >
        {recent.status === "loading" && <LoadingGrid count={4} label="Loading recent products" />}
        {recent.status === "error" && <ErrorState message={recent.error} onRetry={recent.retry} />}
        {recent.status === "success" && recent.data.items.length === 0 && (
          <EmptyState title="Nothing added yet" description="New products will appear here." />
        )}
        {recent.status === "success" && recent.data.items.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {recent.data.items.map((product) => (
              <li key={product.id}>
                <ProductCard product={product} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      {brands.status === "success" && brands.data.length > 0 && (
        <Section id="brands-heading" title="Brands">
          <ul className="flex flex-wrap gap-2">
            {brands.data.map((brand) => (
              <li key={brand.id}>
                <Button asChild variant="outline" size="sm">
                  <Link to={`/products?brand=${brand.id}`}>
                    {brand.name} <span className="text-muted-foreground">({brand.product_count})</span>
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {brands.status === "loading" && <Skeleton className="h-10 w-1/2" />}
    </div>
  );
}

function AgencyGridSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-24 w-full" />
      ))}
      <span className="sr-only">Loading</span>
    </div>
  );
}
