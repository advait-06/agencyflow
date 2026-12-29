import { Link } from "react-router-dom";
import { countText } from "@/lib/format";
import type { CatalogCategory } from "@/lib/types";

export function CategoryTile({ category }: { category: CatalogCategory }) {
  return (
    <Link
      to={`/categories/${category.slug}`}
      className="flex flex-col justify-between rounded-lg border bg-card p-4 transition hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="font-semibold">{category.name}</span>
      <span className="mt-2 text-xs text-muted-foreground">
        {countText(category.product_count, "product")}
        {category.subcategories.length > 0 && ` · ${category.subcategories.length} sub-categories`}
      </span>
    </Link>
  );
}
