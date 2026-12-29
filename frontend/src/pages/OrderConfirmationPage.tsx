import { useState, type FormEvent } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { CheckCircle2, Search } from "lucide-react";
import { catalog } from "@/lib/catalog";
import { errorMessage } from "@/lib/api";
import { buildOrderShareMessage, buildWhatsAppUrl } from "@/lib/share";
import { formatINR, formatDateTime, normalizeMobile, unitsText } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { OrderConfirmation } from "@/lib/types";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function OrderConfirmationPage() {
  const { orderNumber = "" } = useParams();
  const location = useLocation();
  const fromCheckout = (location.state as { order?: OrderConfirmation } | null)?.order ?? null;
  const [order, setOrder] = useState<OrderConfirmation | null>(
    fromCheckout && fromCheckout.order_number === orderNumber ? fromCheckout : null,
  );

  if (!order) return <LookupForm orderNumber={orderNumber} onFound={setOrder} />;
  return <Confirmation order={order} />;
}

/** Opened from a link or after a refresh: the order number and mobile number are both required. */
function LookupForm({ orderNumber, onFound }: { orderNumber: string; onFound: (order: OrderConfirmation) => void }) {
  const [mobile, setMobile] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = normalizeMobile(mobile);
    if (!normalized) {
      setError("Enter the mobile number used for this order.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      onFound(await catalog.lookupOrder(orderNumber, normalized));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-6 py-10">
      <div>
        <h1 className="text-2xl font-bold">Find your order</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Order <span className="font-medium text-foreground">{orderNumber}</span>. Enter the mobile number you used to place it.
        </p>
      </div>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <label htmlFor="lookup-mobile" className="text-sm font-medium">Mobile number</label>
        <Input id="lookup-mobile" type="tel" inputMode="tel" autoComplete="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="98765 43210" />
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" disabled={loading} className="w-full">
          <Search className="h-4 w-4" aria-hidden="true" />
          {loading ? "Searching…" : "Show order"}
        </Button>
      </form>
      <Link to="/" className="text-sm font-medium text-primary hover:underline">Back to the marketplace</Link>
    </div>
  );
}

const STATUS_LABELS: Record<string, string> = {
  pending: "Pending confirmation",
  confirmed: "Confirmed",
  dispatched: "Dispatched",
  completed: "Completed",
  cancelled: "Cancelled",
};

function Confirmation({ order }: { order: OrderConfirmation }) {
  const store = useStore();
  const whatsappNumber = store.config?.whatsapp_number ?? null;
  const groups = new Map<string, OrderConfirmation["items"]>();
  for (const item of order.items) {
    groups.set(item.agency_name, [...(groups.get(item.agency_name) ?? []), item]);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 py-6">
      <div className="flex items-start gap-3">
        <CheckCircle2 className="mt-1 h-7 w-7 shrink-0 text-success" aria-hidden="true" />
        <div>
          <h1 className="text-2xl font-bold">Thank you. Your order is placed.</h1>
          <p className="text-sm text-muted-foreground">We will confirm it with {order.shop_name} shortly.</p>
        </div>
      </div>

      <section aria-labelledby="order-summary" className="rounded-lg border bg-card p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Order number</p>
            <h2 id="order-summary" className="text-xl font-bold">{order.order_number}</h2>
          </div>
          <Badge variant="warning">{STATUS_LABELS[order.status] ?? order.status}</Badge>
        </div>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Shop</dt>
            <dd className="font-medium">{order.shop_name}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Placed on</dt>
            <dd className="font-medium">{formatDateTime(order.created_at)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Items</dt>
            <dd className="font-medium">
              {order.item_count} · {order.total_units} wholesale units
            </dd>
          </div>
          {order.order_total != null && <div><dt>Order total</dt><dd className="font-bold">{formatINR(order.order_total)}</dd></div>}
        </dl>
      </section>

      <section aria-labelledby="order-items" className="space-y-3">
        <h2 id="order-items" className="font-semibold">What you ordered</h2>
        {[...groups.entries()].map(([agencyName, items]) => (
          <div key={agencyName} className="rounded-lg border bg-card">
            <p className="border-b px-4 py-2 text-sm font-semibold">{agencyName}</p>
            <ul className="divide-y">
              {items.map((item, index) => (
                <li key={`${item.product_name}-${item.variant_name}-${index}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                  <span>
                    <span className="font-medium">{item.product_name}</span>
                    {item.brand_name && <span className="text-muted-foreground"> · {item.brand_name}</span>}
                    <span className="block text-muted-foreground">
                      {item.variant_name} · {item.pack_contents}
                    </span>
                  </span>
                  <span className="font-medium">{unitsText(item.quantity, item.sell_as)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <div className="flex flex-col gap-3 sm:flex-row">
        {whatsappNumber && (
          <Button asChild variant="outline">
            <a href={buildWhatsAppUrl(whatsappNumber, buildOrderShareMessage(order))} target="_blank" rel="noopener noreferrer">
              Share this order on WhatsApp
            </a>
          </Button>
        )}
        <Button asChild variant="cta">
          <Link to="/products">Continue shopping</Link>
        </Button>
      </div>
      <Alert tone="info">Quantities are complete selling units. The store confirms prices and delivery details with you directly.</Alert>
    </div>
  );
}
