import { Link } from "react-router-dom";
import { catalog } from "@/lib/catalog";
import { useAsync } from "@/lib/useAsync";
import { useStore } from "@/lib/store";
import { ProductBrowser } from "@/components/shop/ProductBrowser";
import { describe } from "@/lib/offers";
import { CategoryTile } from "@/components/shop/CategoryTile";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/state/States";
import type { ReactNode } from "react";

function Section({
  id,
  title,
  action,
  children,
}: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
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
  const offers = useAsync(async (signal) => {
    const all = [];
    let offset = 0;
    while (true) {
      const page = await catalog.products({ limit: 100, offset }, signal);
      for (const p of page.items)
        for (const v of p.variants)
          if (v.offer) all.push({ p, v, offer: v.offer });
      offset += page.items.length;
      if (!page.items.length || offset >= page.total) return all;
    }
  }, []);
  const brands = useAsync((signal) => catalog.brands(undefined, signal), []);

  return (
    <div className="space-y-7 py-5">
      <h1 className="text-2xl font-bold">
        {store.config?.store_name ?? "Wholesale"}
      </h1>
      {!!offers.data?.length && (
        <Section title="Today’s offers" id="offers">
          <div className="flex snap-x gap-3 overflow-x-auto pb-2">
            {offers.data.map(({ p, v, offer }) => (
              <Link
                key={v.id}
                to={"/products/" + p.id}
                className="flex w-80 max-w-[90%] shrink-0 snap-start items-center gap-4 rounded-2xl bg-emerald-900 p-5 text-white"
              >
                {(v.image_url || p.image_url) && (
                  <img
                    className="h-16 w-16 rounded-xl bg-white object-contain"
                    alt=""
                    src={v.image_url || p.image_url || ""}
                  />
                )}
                <div>
                  <p className="text-sm">
                    {p.name} · {v.name}
                  </p>
                  <p className="mt-1 font-bold text-amber-200">
                    {describe(offer)}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </Section>
      )}
      <Section id="categories-heading" title="Shop by category">
        {store.categoriesLoading && <AgencyGridSkeleton />}
        {!store.categoriesLoading && store.categoriesError && (
          <ErrorState
            message={store.categoriesError}
            onRetry={store.retryCategories}
          />
        )}
        {!store.categoriesLoading &&
          !store.categoriesError &&
          store.categories.length === 0 && (
            <EmptyState
              title="No categories yet"
              description="Categories appear here once products are listed in them."
            />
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

      <Section id="all" title="All products">
        <ProductBrowser home scope={{}} />
      </Section>
      {brands.status === "success" && brands.data.length > 0 && (
        <Section id="brands-heading" title="Brands">
          <ul className="flex flex-wrap gap-2">
            {brands.data.map((brand) => (
              <li key={brand.id}>
                <Button asChild variant="outline" size="sm">
                  <Link to={`/products?brand=${brand.id}`}>
                    {brand.name}{" "}
                    <span className="text-muted-foreground">
                      ({brand.product_count})
                    </span>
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
    <div
      role="status"
      aria-label="Loading"
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
    >
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-24 w-full" />
      ))}
      <span className="sr-only">Loading</span>
    </div>
  );
}
