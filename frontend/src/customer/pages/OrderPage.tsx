import { Link, useParams } from "react-router-dom";
import { customerApi } from "../customerApi";
import { AccountNav } from "../components/AccountNav";
import { useAsync } from "@/lib/useAsync";
import { formatINR, formatDateTime, unitsText } from "@/lib/format";
import { EmptyState, ErrorState, LoadingLines } from "@/components/state/States";
import { Button } from "@/components/ui/button";

export default function OrderPage() {
  const { id = "" } = useParams();
  const order = useAsync((signal) => customerApi.order(id, signal), [id]);

  return (
    <div className="space-y-6 py-6">
      <AccountNav />
      {order.status === "loading" && <LoadingLines count={3} label="Loading order" />}
      {order.status === "error" && order.httpStatus === 404 && (
        <EmptyState title="Order not found" description="This order is not on your account." action={<Button asChild variant="outline"><Link to="/account/orders">Back to my orders</Link></Button>} />
      )}
      {order.status === "error" && order.httpStatus !== 404 && <ErrorState message={order.error} onRetry={order.retry} />}
      {order.status === "success" && (
        <div className="space-y-4">
          <header>
            <h1 className="text-2xl font-bold">{order.data.order_number}</h1>
            <p className="text-sm text-muted-foreground">Placed {formatDateTime(order.data.created_at)} for {order.data.shop_name}</p>
            {order.data.order_total != null && <p className="font-bold">Order total {formatINR(order.data.order_total)}</p>}
          </header>
          <ul className="divide-y rounded-lg border bg-card">
            {order.data.items.map((line, index) => (
              <li key={`${line.product_name}-${index}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span>
                  <span className="font-medium">{line.product_name}</span>
                  {line.brand_name && <span className="text-muted-foreground"> · {line.brand_name}</span>}
                  <span className="block text-muted-foreground">{line.agency_name} · {line.variant_name} · {line.pack_contents}</span>
                </span>
                <span className="font-medium">{unitsText(line.quantity, line.sell_as)}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">{order.data.item_count} items · {order.data.total_units} wholesale units</p>
        </div>
      )}
    </div>
  );
}
