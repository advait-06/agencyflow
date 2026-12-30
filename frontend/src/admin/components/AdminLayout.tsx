import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { ReceiptText, BarChart3, Boxes, Database, ExternalLink, FolderTree, Layers, LayoutDashboard, LogOut, Package, Settings, Store, Tag, Users, UserCog } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAdminSession } from "../session";
import { NotificationBell } from "./NotificationBell";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true, superOnly: false },
  { to: "/admin/agencies", label: "Agencies", icon: Store, end: false, superOnly: false },
  { to: "/admin/brands", label: "Brands", icon: Tag, end: false, superOnly: false },
  { to: "/admin/categories", label: "Categories", icon: FolderTree, end: false, superOnly: false },
  { to: "/admin/products", label: "Products", icon: Package, end: false, superOnly: false },
  { to: "/admin/variants", label: "Product variants", icon: Layers, end: false, superOnly: false },
  { to: "/admin/orders", label: "Orders", icon: Boxes, end: false, superOnly: false },
  { to: "/admin/bills", label: "Bills", icon: ReceiptText, end: false, superOnly: false },
  { to: "/admin/customers", label: "Customers", icon: Users, end: false, superOnly: false },
  { to: "/admin/reports", label: "Reports", icon: BarChart3, end: false, superOnly: false },
  { to: "/admin/users", label: "Administrator accounts", icon: UserCog, end: false, superOnly: true },
  { to: "/admin/database", label: "Database", icon: Database, end: false, superOnly: true },
  { to: "/admin/settings", label: "Settings", icon: Settings, end: false, superOnly: false },
];

export function AdminLayout() {
  const { signOut, user, csrf } = useAdminSession();
  const navigate = useNavigate();
  const items = NAV.filter((item) => !item.superOnly || user?.role === "super_admin");

  return (
    <div className="flex min-h-screen flex-col bg-secondary/40 md:flex-row">
      <aside className="border-b bg-white md:w-60 md:shrink-0 md:border-b-0 md:border-r">
        <div className="px-4 py-3 md:py-5">
          <Link to="/admin" className="font-bold">{user?.shop??"Admin dashboard"}</Link>
          {user && <p className="text-xs text-muted-foreground">{user.display_name} · {user.role === "super_admin" ? "Super admin" : "Admin"}</p>}
        </div>
        <nav aria-label="Admin" className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col md:px-3 md:pb-0">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => cn("flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium hover:bg-secondary", isActive && "bg-secondary text-primary")}
            >
              <item.icon className="h-4 w-4" aria-hidden="true" />
              {item.label}
            </NavLink>
          ))}
          <a href="/" className="flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-secondary">
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            Storefront
          </a>
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-end gap-2 border-b bg-white px-4 py-2 md:px-6">
          <NotificationBell />
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              signOut();
              navigate("/admin/login", { replace: true });
            }}
            aria-label={csrf ? "Log out" : "Log out"}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Log out
          </Button>
        </header>
        <main className="flex-1 space-y-6 p-4 md:p-6">
          <Outlet />
        </main>
        <p className="px-6 pb-4 text-xs text-muted-foreground">
          Internal figures. Visible to administrators only and never shown to customers.
        </p>
      </div>
    </div>
  );
}
