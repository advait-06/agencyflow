import { useState } from "react";
import { Link } from "react-router-dom";
import { customerApi } from "../customerApi";
import { AccountNav } from "../components/AccountNav";
import { useAsync } from "@/lib/useAsync";
import { countText, formatDateTime } from "@/lib/format";
import { EmptyState, ErrorState, LoadingLines } from "@/components/state/States";
import { Button } from "@/components/ui/button";

const STATUS_LABEL: Record<string, string> = {
  pending: "Pending confirmation",
  confirmed: "Confirmed",
  dispatched: "Dispatched",
  completed: "Completed",
  cancelled: "Cancelled",
};
const PAGE = 20;

export default function OrdersPage() {
  const [offset, setOffset] = useState(0);
  const orders = useAsync((signal) => customerApi.orders({ limit: PAGE, offset }, signal), [offset]);

  return (
    <div className="space-y-6 py-6">
      <h1 className="text-2xl font-bold">My orders</h1>
      <AccountNav />

      {orders.status === "loading" && <LoadingLines count={3} label="Loading your orders" />}
      {orders.status === "error" && <ErrorState message={orders.error} onRetry={orders.retry} />}
      {orders.status === "success" && orders.data.total === 0 && (
        <EmptyState title="No orders yet" description="Orders you place will appear here." action={<Button asChild variant="cta"><Link to="/products">Start shopping</Link></Button>} />
      )}
      {orders.status === "success" && orders.data.items.length > 0 && (
        <>
          <p className="text-sm text-muted-foreground">{countText(orders.data.total, "order")}</p>
          <ul className="divide-y rounded-lg border bg-card">
            {orders.data.items.map((order) => (
              <li key={order.id}>
                <Link to={`/account/orders/${order.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-secondary/40">
                  <span>
                    <span className="font-medium">{order.order_number}</span>
                    <span className="block text-xs text-muted-foreground">
                      {formatDateTime(order.created_at)} · {countText(order.item_count, "item")} · {order.total_units} units
                    </span>
                  </span>
                  <span className="text-sm font-medium">{STATUS_LABEL[order.status] ?? order.status}</span>
                </Link>
              </li>
            ))}
          </ul>
          {orders.data.total > offset + PAGE && (
            <div className="flex justify-center">
              <Button variant="outline" onClick={() => setOffset(offset + PAGE)}>Show more</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
