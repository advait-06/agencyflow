import { useSearchParams } from "react-router-dom";
import { ProductBrowser } from "@/components/shop/ProductBrowser";

/** Marketplace-wide search and browsing across every agency. */
export default function ProductsPage() {
  const [params] = useSearchParams();
  const q = params.get("q")?.trim() ?? "";
  return (
    <div className="space-y-6 py-6">
      <h1 className="text-2xl font-bold md:text-3xl">{q ? `Results for “${q}”` : "All products"}</h1>
      <ProductBrowser scope={{}} showAgencyFilter emptyTitle={q ? "Nothing matched your search" : "No products yet"} />
    </div>
  );
}
