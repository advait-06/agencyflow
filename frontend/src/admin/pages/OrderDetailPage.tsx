import { OrderSlip } from "../components/OrderSlip";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { MessageCircle } from "lucide-react";
import { adminApi } from "../adminApi";
import { useAdminData, useAdminSession } from "../session";
import { StatusBadge } from "../components/StatusBadge";
import { ACTION_LABEL, STATUS_LABEL } from "../status";
import type { OrderStatus } from "../types";
import { errorMessage } from "@/lib/api";
import { buildWhatsAppUrl } from "@/lib/share";
import { formatDateTime, formatINR, unitsText } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState, EmptyState } from "@/components/state/States";
import { Textarea } from "./Textarea";

const DESTRUCTIVE: OrderStatus[] = ["cancelled"];

export default function OrderDetailPage() {
  const { id = "" } = useParams();
  const { csrf } = useAdminSession();
  const order = useAdminData((adminToken, signal) => adminApi.order(adminToken, id, signal), [id]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionDone, setActionDone] = useState<string | null>(null);

  if (order.status === "loading") {
    return (
      <div role="status" aria-label="Loading order" className="space-y-4">
        <Skeleton className="h-10 w-1/3" />
        <Skeleton className="h-48 w-full" />
        <span className="sr-only">Loading order</span>
      </div>
    );
  }
  if (order.status === "error") {
    if (order.httpStatus === 404) {
      return <EmptyState title="Order not found" description="It may have been removed." action={<Button asChild variant="outline"><Link to="/admin/orders">Back to orders</Link></Button>} />;
    }
    return <ErrorState message={order.error} onRetry={order.retry} />;
  }

  const detail = order.data;

  async function move(target: OrderStatus) {
    if (!csrf) return;
    if (DESTRUCTIVE.includes(target) && !window.confirm(`Cancel order ${detail.order_number}? A cancelled order cannot be reopened.`)) return;
    setBusy(true);
    setActionError(null);
    setActionDone(null);
    try {
      await adminApi.changeStatus(csrf, detail.id, target, note);
      setNote("");
      setActionDone(`${detail.order_number} is now ${STATUS_LABEL[target].toLowerCase()}.`);
      order.retry();
    } catch (cause) {
      setActionError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const shopWhatsApp = buildWhatsAppUrl(
    `91${detail.mobile}`,
    `Hello ${detail.shop_name}, this is about your order ${detail.order_number}.`,
  );

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link to="/admin/orders" className="hover:underline">Orders</Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{detail.order_number}</span>
      </nav>

      <header className="flex flex-col gap-3 rounded-lg border bg-white p-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold">{detail.order_number}</h1>
            <StatusBadge status={detail.status} />
          </div>
          <p className="text-sm">
            <span className="font-medium">{detail.shop_name}</span> · <a href={`tel:+91${detail.mobile}`} className="hover:underline">{detail.mobile}</a>
          </p>
          <p className="text-sm text-muted-foreground">Placed {formatDateTime(detail.created_at)}</p>
        </div>
        <div className="flex flex-col gap-2 sm:items-end">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Internal order value</p>
          <p className="text-2xl font-bold tabular-nums">{formatINR(detail.internal_value)}</p>
          <p className="text-xs text-muted-foreground">Admin only</p>
          <Button asChild variant="outline" size="sm">
            <a href={shopWhatsApp} target="_blank" rel="noopener noreferrer">
              <MessageCircle className="h-4 w-4" aria-hidden="true" /> Message shop on WhatsApp
            </a>
          </Button>
        </div>
      </header>
      <OrderSlip key={detail.id} order={detail} />

      <Card>
        <CardContent className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">Update status</h2>
            <p className="text-sm text-muted-foreground">
              {detail.next_statuses.length === 0
                ? "This order is in a final state. No further changes are possible."
                : "Choose the next step. Each change is recorded in the history below."}
            </p>
          </div>
          {detail.next_statuses.length > 0 && (
            <>
              <div className="flex flex-wrap gap-2">
                {detail.next_statuses.map((target) => (
                  <Button
                    key={target}
                    variant={DESTRUCTIVE.includes(target as OrderStatus) ? "destructive" : target === "confirmed" ? "cta" : "default"}
                    disabled={busy}
                    onClick={() => move(target as OrderStatus)}
                  >
                    {ACTION_LABEL[target as OrderStatus]}
                  </Button>
                ))}
              </div>
              <Textarea
                id="status-note"
                label="Note for this change (optional)"
                value={note}
                maxLength={500}
                onChange={setNote}
                placeholder="e.g. Confirmed by phone, dispatch on Monday"
              />
            </>
          )}
          {actionError && <Alert tone="error">{actionError}</Alert>}
          {actionDone && <Alert tone="success">{actionDone}</Alert>}
        </CardContent>
      </Card>

      <section aria-labelledby="order-lines" className="space-y-3">
        <h2 id="order-lines" className="text-lg font-semibold">Items</h2>
        <div className="overflow-x-auto rounded-lg border bg-white">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3">Agency</th>
                <th scope="col" className="px-4 py-3">Product</th>
                <th scope="col" className="px-4 py-3">Size and pack</th>
                <th scope="col" className="px-4 py-3 text-right">Ordered</th>
                <th scope="col" className="px-4 py-3 text-right">Unit price</th>
                <th scope="col" className="px-4 py-3 text-right">Line value</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {detail.items.map((line) => (
                <tr key={line.id}>
                  <td className="px-4 py-3">{line.agency_name}</td>
                  <td className="px-4 py-3">
                    <span className="font-medium">{line.product_name}</span>
                    {line.brand_name && <span className="block text-xs text-muted-foreground">{line.brand_name}</span>}
                  </td>
                  <td className="px-4 py-3">
                    {line.variant_name}
                    <span className="block text-xs text-muted-foreground">{line.pack_contents} · sold as {line.sell_as}</span>
                  </td>
                  <td className="px-4 py-3 text-right font-medium">{unitsText(line.quantity, line.sell_as)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatINR(line.unit_price)}</td>
                  <td className="px-4 py-3 text-right font-medium tabular-nums">{formatINR(line.line_amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t bg-secondary/40 text-sm font-semibold">
              <tr>
                <th scope="row" colSpan={5} className="px-4 py-3 text-right">Internal order value (admin only)</th>
                <td className="px-4 py-3 text-right tabular-nums">{formatINR(detail.internal_value)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section aria-labelledby="history" className="space-y-3">
        <h2 id="history" className="text-lg font-semibold">History</h2>
        <ol className="space-y-3 border-l pl-4">
          {detail.events.map((event) => (
            <li key={event.id} className="relative">
              <span aria-hidden="true" className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
              <p className="text-sm font-medium">
                {event.from_status ? `${STATUS_LABEL[event.from_status as OrderStatus]} → ` : ""}
                {STATUS_LABEL[event.to_status]}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatDateTime(event.changed_at)} · {event.changed_by === "customer" ? "Placed by shop" : event.changed_by === "system" ? "Recorded" : "Store staff"}
              </p>
              {event.note && <p className="mt-1 text-sm">{event.note}</p>}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
