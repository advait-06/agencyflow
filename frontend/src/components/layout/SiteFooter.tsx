import { Link } from "react-router-dom";
import { useStore } from "@/lib/store";

export function SiteFooter() {
  const { config } = useStore();
  return (
    <footer className="mt-12 border-t bg-secondary/60">
      <div className="container flex flex-col gap-2 py-6 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between">
        <p className="font-medium text-foreground">{config?.store_name ?? ""}</p>
        <p>Wholesale orders only. Quantities are in complete selling units such as boxes and tins.</p>
        <div className="flex gap-4">
          {config?.sellers&&<Link to="/super-admin">Super admin</Link>}
          <Link to="/products" className="hover:underline">
            All products
          </Link>
          <Link to="/cart" className="hover:underline">
            Cart
          </Link>
        </div>
      </div>
    </footer>
  );
}
