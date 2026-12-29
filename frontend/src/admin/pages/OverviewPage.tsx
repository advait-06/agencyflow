import { Link } from "react-router-dom";
import { adminApi } from "../adminApi";
import { useAdminData } from "../session";
import { StatCard } from "../components/StatCard";
import { StatusBadge } from "../components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState, EmptyState } from "@/components/state/States";
import { formatDateTime, formatINR, countText } from "@/lib/format";

export default function OverviewPage() {
  const overview = useAdminData((token, signal) => adminApi.overview(token, signal), []);
  const recent = useAdminData((token, signal) => adminApi.orders(token, { limit: 8 }, signal), []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Overview</h1>
          <p className="text-sm text-muted-foreground">Figures use the {overview.data?.timezone ?? "store"} timezone.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="cta" size="sm">
            <Link to="/admin/orders?status=pending">View pending orders</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/admin/customers">Customers</Link>
          </Button>
        </div>
      </div>

      {overview.status === "loading" && <Skeleton className="h-40 w-full" />}
      {overview.status === "error" && <ErrorState message={overview.error} onRetry={overview.retry} />}
      {overview.status === "success" && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Total orders" value={overview.data.total_orders} />
            <StatCard label="Orders today" value={overview.data.orders_today} />
            <StatCard label="Pending" value={overview.data.pending} hint="Waiting for confirmation" />
            <StatCard label="Confirmed" value={overview.data.confirmed} />
            <StatCard label="Dispatched" value={overview.data.dispatched} />
            <StatCard label="Completed" value={overview.data.completed} />
            <StatCard label="Cancelled" value={overview.data.cancelled} />
            <StatCard label="Active sales value" value={formatINR(overview.data.active_sales_value)} hint="Admin only. Excludes cancelled orders." />
          </div>
          <p className="text-xs text-muted-foreground">{overview.data.active_sales_note}</p>
        </>
      )}

      <section aria-labelledby="recent-orders" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 id="recent-orders" className="text-lg font-semibold">Recent orders</h2>
          <Link to="/admin/orders" className="text-sm font-medium text-primary hover:underline">All orders</Link>
        </div>
        {recent.status === "loading" && <Skeleton className="h-40 w-full" />}
        {recent.status === "error" && <ErrorState message={recent.error} onRetry={recent.retry} />}
        {recent.status === "success" && recent.data.items.length === 0 && (
          <EmptyState title="No orders yet" description="Orders placed by shops will appear here." />
        )}
        {recent.status === "success" && recent.data.items.length > 0 && (
          <ul className="divide-y rounded-lg border bg-white">
            {recent.data.items.map((order) => (
              <li key={order.id}>
                <Link to={`/admin/orders/${order.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-secondary/50">
                  <span className="min-w-0">
                    <span className="block font-medium">{order.order_number} · {order.shop_name}</span>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(order.created_at)} · {countText(order.item_count, "item")} · {order.total_units} units
                    </span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="text-sm font-medium tabular-nums">{formatINR(order.internal_value)}</span>
                    <StatusBadge status={order.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
