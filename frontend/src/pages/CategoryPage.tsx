import { Link, useParams } from "react-router-dom";
import { catalog } from "@/lib/catalog";
import { useAsync } from "@/lib/useAsync";
import { ProductBrowser } from "@/components/shop/ProductBrowser";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/state/States";
import { Layers } from "lucide-react";

/** Top-level category, or one of its subcategories when /categories/:slug/:subSlug is used. */
export default function CategoryPage() {
  const { slug = "", subSlug } = useParams();
  const categories = useAsync((signal) => catalog.categories(signal), []);

  if (categories.status === "loading") {
    return (
      <div role="status" aria-label="Loading category" className="space-y-4 py-6">
        <Skeleton className="h-10 w-1/3" />
        <Skeleton className="h-64 w-full" />
        <span className="sr-only">Loading category</span>
      </div>
    );
  }
  if (categories.status === "error") return <ErrorState message={categories.error} onRetry={categories.retry} />;

  const top = categories.data.find((category) => category.slug === slug);
  const sub = subSlug ? top?.subcategories.find((child) => child.slug === subSlug) : undefined;
  if (!top || (subSlug && !sub)) {
    return (
      <EmptyState
        icon={Layers}
        title="Category not found"
        description="This category does not exist or has no products yet."
        action={<Button asChild><Link to="/products">Browse all products</Link></Button>}
      />
    );
  }

  const title = sub ? sub.name : top.name;
  return (
    <div className="space-y-6 py-6">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link to="/" className="hover:underline">Home</Link>
        <span aria-hidden="true"> / </span>
        {sub ? (
          <>
            <Link to={`/categories/${top.slug}`} className="hover:underline">{top.name}</Link>
            <span aria-hidden="true"> / </span>
            <span aria-current="page">{sub.name}</span>
          </>
        ) : (
          <span aria-current="page">{top.name}</span>
        )}
      </nav>

      <h1 className="text-2xl font-bold md:text-3xl">{title}</h1>

      {!sub && top.subcategories.length > 0 && (
        <ul className="flex flex-wrap gap-2 text-sm" aria-label="Subcategories">
          {top.subcategories.map((child) => (
            <li key={child.id}>
              <Link to={`/categories/${top.slug}/${child.slug}`} className="rounded-full border px-3 py-1 hover:bg-secondary">
                {child.name} <span className="text-muted-foreground">({child.product_count})</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <ProductBrowser
        scope={sub ? { subcategorySlug: sub.slug } : { categorySlug: top.slug }}
        emptyTitle={`No products in ${title} yet`}
      />
    </div>
  );
}
