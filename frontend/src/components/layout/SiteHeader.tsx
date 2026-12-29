import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ShoppingCart, Store } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useCart } from "@/lib/cart";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { AccountLink } from "./AccountLink";

export function SearchBox({ className }: { className?: string }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [value, setValue] = useState(params.get("q") ?? "");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = value.trim();
    navigate(query ? `/products?q=${encodeURIComponent(query)}` : "/products");
  }

  return (
    <form role="search" onSubmit={submit} className={className}>
      <label htmlFor="site-search" className="sr-only">
        Search products, brands and agencies
      </label>
      <div className="flex w-full overflow-hidden rounded-md bg-white shadow-sm focus-within:ring-2 focus-within:ring-cta">
        <input
          id="site-search"
          type="search"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Search products, brands and agencies"
          className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
        <Button type="submit" variant="cta" className="h-auto rounded-none px-4" aria-label="Search">
          Search
        </Button>
      </div>
    </form>
  );
}

export function SiteHeader() {
  const { config, categories } = useStore();
  const { summary } = useCart();

  return (
    <header className="sticky top-0 z-40 text-white">
      <div className="bg-header">
        <div className="container flex flex-wrap items-center gap-3 py-2 md:flex-nowrap md:gap-6">
          <Link to="/" className="flex shrink-0 items-center gap-2 rounded-sm px-1 text-lg font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cta">
            <Store className="h-6 w-6 text-cta" aria-hidden="true" />
            <span>{config?.store_name ?? "Marketplace"}</span>
          </Link>

          <SearchBox className="order-3 w-full md:order-none md:flex-1" />

          <AccountLink />

          <Link
            to="/cart"
            aria-label={`Cart, ${summary.lineCount} ${summary.lineCount === 1 ? "item" : "items"}`}
            className="ml-auto flex shrink-0 items-center gap-2 rounded-md px-2 py-1 text-sm font-semibold hover:bg-header-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cta"
          >
            <span className="relative">
              <ShoppingCart className="h-6 w-6" aria-hidden="true" />
              {summary.lineCount > 0 && (
                <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-cta px-1 text-xs font-bold text-cta-ink">
                  {summary.lineCount}
                </span>
              )}
            </span>
            <span className="hidden sm:inline">Cart</span>
          </Link>
        </div>
      </div>

      <nav aria-label="Categories" className="bg-header-2">
        <div className="container flex items-center gap-5 overflow-x-auto whitespace-nowrap py-2 text-sm">
          <Link to="/products" className="font-semibold hover:underline">
            All products
          </Link>
          {categories.map((category) => (
            <Link key={category.id} to={`/categories/${category.slug}`} className="hover:underline">
              {category.name}
            </Link>
          ))}
        </div>
      </nav>
    </header>
  );
}
