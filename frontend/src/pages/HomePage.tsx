import { Link } from "react-router-dom";
import { catalog } from "@/lib/catalog";
import { useAsync } from "@/lib/useAsync";
import { useStore } from "@/lib/store";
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

  const opening = agencies.status === "success" && agencies.data.length === 0 && recent.status === "success" && recent.data.items.length === 0;

  return (
    <div className="space-y-9 py-5">
      <section className="grid items-center overflow-hidden rounded-3xl bg-[#09523f] px-7 text-white md:grid-cols-[1.35fr_1fr] md:px-12">
        <div className="pt-8 md:py-10">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-200">{store.config?.store_name ?? "Wholesale"} · Trade customers</p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight md:text-5xl">Stock your shop<br/>in one order.</h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-white/90 md:text-base">
            {opening ? "Our wholesale catalogue is on its way. Set up your shop account now so you’re ready to order." : "Choose packs, boxes and cases across agencies. Add them all to one cart and check out together."}
          </p>
          <Button asChild variant="cta" className="mt-6 rounded-full px-6">
            <Link to={opening ? "/account/register" : "/products"}>{opening ? "Create a shop account" : "Browse products"}</Link>
          </Button>
        </div>
        <img alt="" className="mx-auto w-60 md:w-full md:max-w-sm" src="/wholesale.svg" />
      </section>
      {opening ? <section className="grid gap-4 sm:grid-cols-3">
        {[
          ["Choose your agencies", "Find the brands and distributors your shop buys from."],
          ["Select wholesale packs", "Compare pack sizes and choose how many selling units you need."],
          ["Track each order", "Sign in to follow your orders from confirmation to dispatch."]
        ].map(([title,copy],i) => <div className="rounded-2xl bg-emerald-50/70 p-6" key={title}>
          <span className="text-xs font-bold text-emerald-700">0{i+1}</span>
          <h2 className="mt-2 font-bold">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{copy}</p>
        </div>)}
      </section> : <>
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
      </>}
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
