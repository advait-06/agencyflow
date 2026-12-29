import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { catalog } from "@/lib/catalog";
import { errorMessage } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import { countText } from "@/lib/format";
import type { CatalogProduct, ProductQuery } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { EmptyState, ErrorState, LoadingGrid } from "@/components/state/States";
import { ProductCard } from "./ProductCard";

export const PAGE_SIZE = 12;

/** Fixed scope from the page (an agency storefront or a category). */
export interface BrowseScope {
  agencySlug?: string;
  categorySlug?: string;
  subcategorySlug?: string;
}

interface ProductBrowserProps {
  scope: BrowseScope;
  showAgencyFilter?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
}

/**
 * Product grid with filters kept in the URL (so back, refresh and sharing work).
 * It works for any agency or category returned by the API. Nothing is hardcoded.
 */
export function ProductBrowser({ scope, showAgencyFilter = false, emptyTitle = "No products match", emptyDescription }: ProductBrowserProps) {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const brandId = params.get("brand") ?? "";
  const inStock = params.get("stock") === "1";
  const sort = params.get("sort") === "name" ? "name" : "newest";
  const agencyParam = params.get("agency") ?? "";
  const agencySlug = scope.agencySlug ?? (showAgencyFilter && agencyParam ? agencyParam : undefined);

  const query: ProductQuery = {
    q: q || undefined,
    agency_slug: agencySlug,
    category_slug: scope.categorySlug,
    subcategory_slug: scope.subcategorySlug,
    brand_id: brandId || undefined,
    in_stock: inStock || undefined,
    sort,
  };
  const key = JSON.stringify(query);

  // Paging is tied to the filter key, so changing any filter starts again from page one.
  const [page, setPage] = useState({ key, offset: 0 });
  const offset = page.key === key ? page.offset : 0;

  const [items, setItems] = useState<CatalogProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    setError(null);
    catalog
      .products({ ...JSON.parse(key), limit: PAGE_SIZE, offset }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setItems((previous) => (offset === 0 ? result.items : [...previous, ...result.items]));
        setTotal(result.total);
        setStatus("success");
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(errorMessage(cause));
        setStatus("error");
      });
    return () => controller.abort();
  }, [key, offset, retryTick]);

  const brands = useAsync((signal) => catalog.brands(agencySlug, signal), [agencySlug]);
  const agencies = useAsync((signal) => (showAgencyFilter ? catalog.agencies(signal) : Promise.resolve([])), [showAgencyFilter]);

  function setParam(name: string, value: string) {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );
  }

  const hasFilters = Boolean(brandId || inStock || sort !== "newest" || agencyParam);
  const loadingFirstPage = status === "loading" && offset === 0;
  // Not tied to status, so the button can show its own loading state while the next page loads.
  const hasMore = items.length > 0 && items.length < total;

  return (
    <section aria-label="Products" className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        {showAgencyFilter && (
          <FilterSelect
            id="filter-agency"
            label="Agency"
            value={agencyParam}
            onChange={(value) => setParam("agency", value)}
            options={[
              { value: "", label: "All agencies" },
              ...(agencies.data ?? []).map((agency) => ({ value: agency.slug, label: agency.name })),
            ]}
          />
        )}
        <FilterSelect
          id="filter-brand"
          label="Brand"
          value={brandId}
          onChange={(value) => setParam("brand", value)}
          options={[
            { value: "", label: "All brands" },
            ...(brands.data ?? []).map((brand) => ({ value: brand.id, label: brand.name })),
          ]}
        />
        <FilterSelect
          id="filter-sort"
          label="Sort by"
          value={sort}
          onChange={(value) => setParam("sort", value === "name" ? "name" : "")}
          options={[
            { value: "newest", label: "Newest first" },
            { value: "name", label: "Name A to Z" },
          ]}
        />
        <label className="flex h-10 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-input"
            checked={inStock}
            onChange={(event) => setParam("stock", event.target.checked ? "1" : "")}
          />
          In stock only
        </label>
        {hasFilters && (
          <Button
            variant="link"
            size="sm"
            onClick={() =>
              setParams(
                (previous) => {
                  const next = new URLSearchParams(previous);
                  ["brand", "stock", "sort", "agency"].forEach((name) => next.delete(name));
                  return next;
                },
                { replace: true },
              )
            }
          >
            Clear filters
          </Button>
        )}
      </div>

      <p aria-live="polite" className="text-sm text-muted-foreground">
        {status === "success" && total > 0 ? `${countText(total, "product")} found` : ""}
      </p>

      {status === "error" && items.length === 0 && (
        <ErrorState message={error ?? "Please try again."} onRetry={() => setRetryTick((n) => n + 1)} />
      )}

      {loadingFirstPage && <LoadingGrid />}

      {status === "success" && total === 0 && (
        <EmptyState
          title={emptyTitle}
          description={emptyDescription ?? (hasFilters || q ? "Try different filters or a shorter search." : "Products will appear here once they are added.")}
          action={
            hasFilters || q ? (
              <Button variant="outline" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
                Clear search and filters
              </Button>
            ) : undefined
          }
        />
      )}

      {items.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-4" aria-label="Product results">
          {items.map((product) => (
            <li key={product.id}>
              <ProductCard product={product} />
            </li>
          ))}
        </ul>
      )}

      {status === "error" && items.length > 0 && (
        <Alert tone="error">
          <div className="flex flex-wrap items-center gap-3">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={() => setRetryTick((n) => n + 1)}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      {hasMore && (
        <div className="flex justify-center pt-2">
          <Button variant="outline" onClick={() => setPage({ key, offset: offset + PAGE_SIZE })} disabled={status === "loading"}>
            {status === "loading" ? "Loading…" : `Show more (${items.length} of ${total})`}
          </Button>
        </div>
      )}
    </section>
  );
}

function FilterSelect({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 min-w-[10rem] rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {options.map((option) => (
          <option key={option.value || "all"} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
