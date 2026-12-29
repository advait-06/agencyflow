import { Link, useParams } from "react-router-dom";
import { useState } from "react";
import { adminApi } from "../adminApi";
import { useAdminSession } from "../session";
import type { AdminCustomerDetail } from "../types";
import { useToast } from "../ui/Toast";
import { ConfirmDialog } from "../ui/Modal";
import { errorMessage } from "@/lib/api";
import { useAdminData } from "../session";
import { StatCard } from "../components/StatCard";
import { StatusBadge } from "../components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState, EmptyState } from "@/components/state/States";
import { countText, formatDateTime, formatINR, unitsText } from "@/lib/format";

function AccountCard({ customerId, account, onChanged }: { customerId: string; account: AdminCustomerDetail["account"] | undefined; onChanged: () => void }) {
  const { csrf } = useAdminSession();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!account || !account.has_account) {
    return <div className="rounded-lg border bg-white p-4 text-sm text-muted-foreground">This shop has ordered as a guest and has not registered an account.</div>;
  }
  async function toggle() {
    if (!csrf) return;
    setBusy(true);
    try {
      const next = !(account?.is_active ?? false);
      await adminApi.setCustomerAccount(csrf, customerId, next);
      toast.success(next ? "Sign-in enabled." : "Sign-in disabled. The customer has been signed out.");
      onChanged();
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-4 text-sm">
      <div>
        <p className="font-medium">Account: {account.owner_name} · {account.is_active ? "Sign-in enabled" : "Sign-in disabled"}</p>
        <p className="text-muted-foreground">{account.email ?? "No email on file"}{account.last_login_at && ` · last signed in ${new Date(account.last_login_at).toLocaleString("en-IN")}`}</p>
      </div>
      <Button variant={account.is_active ? "outline" : "default"} onClick={() => (account.is_active ? setConfirming(true) : toggle())} disabled={busy}>
        {account.is_active ? "Disable sign-in" : "Enable sign-in"}
      </Button>
      <ConfirmDialog open={confirming} title="Disable this customer's sign-in?" message="They will be signed out everywhere and cannot sign in until you enable it again. Their orders are kept." confirmLabel="Disable sign-in" destructive busy={busy} onConfirm={toggle} onCancel={() => setConfirming(false)} />
    </div>
  );
}

export default function CustomerDetailPage() {
  const { id = "" } = useParams();
  const customer = useAdminData((token, signal) => adminApi.customer(token, id, signal), [id]);

  if (customer.status === "loading") {
    return (
      <div role="status" aria-label="Loading customer" className="space-y-4">
        <Skeleton className="h-10 w-1/3" />
        <Skeleton className="h-40 w-full" />
        <span className="sr-only">Loading customer</span>
      </div>
    );
  }
  if (customer.status === "error") {
    if (customer.httpStatus === 404) {
      return <EmptyState title="Customer not found" action={<Button asChild variant="outline"><Link to="/admin/customers">Back to customers</Link></Button>} />;
    }
    return <ErrorState message={customer.error} onRetry={customer.retry} />;
  }

  const c = customer.data;
  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link to="/admin/customers" className="hover:underline">Customers</Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{c.shop_name}</span>
      </nav>

      <header>
        <h1 className="text-2xl font-bold">{c.shop_name}</h1>
        <p className="text-sm text-muted-foreground">
          <a href={`tel:+91${c.mobile}`} className="hover:underline">{c.mobile}</a>
          {c.first_order_at && <> · First order {formatDateTime(c.first_order_at)}</>}
          {c.last_order_at && <> · Last order {formatDateTime(c.last_order_at)}</>}
        </p>
      </header>

      <AccountCard customerId={c.id} account={c.account} onChanged={() => customer.retry()} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Active orders" value={c.active_order_count} hint={`${c.cancelled_count} cancelled`} />
        <StatCard label="Wholesale units" value={c.active_units} />
        <StatCard label="Internal value" value={formatINR(c.active_value)} hint="Admin only" />
      </div>

      <section aria-labelledby="cumulative" className="space-y-3">
        <div>
          <h2 id="cumulative" className="text-lg font-semibold">Cumulative purchases</h2>
          <p className="text-sm text-muted-foreground">Everything this shop has ordered, across all orders, excluding cancelled ones.</p>
        </div>
        {c.purchases.length === 0 ? (
          <EmptyState title="No purchases yet" description="Completed orders will add to this summary." />
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-white">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3">Agency</th>
                  <th scope="col" className="px-4 py-3">Product</th>
                  <th scope="col" className="px-4 py-3">Size and pack</th>
                  <th scope="col" className="px-4 py-3 text-right">Total ordered</th>
                  <th scope="col" className="px-4 py-3 text-right">Orders</th>
                  <th scope="col" className="px-4 py-3">Last ordered</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {c.purchases.map((p) => (
                  <tr key={`${p.agency_id}-${p.product_id}-${p.variant_id}`}>
                    <td className="px-4 py-3">{p.agency_name}</td>
                    <td className="px-4 py-3">
                      <span className="font-medium">{p.product_name}</span>
                      {p.brand_name && <span className="block text-xs text-muted-foreground">{p.brand_name}</span>}
                    </td>
                    <td className="px-4 py-3">
                      {p.variant_name}
                      <span className="block text-xs text-muted-foreground">{p.pack_contents}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">{unitsText(p.total_quantity, p.sell_as)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{countText(p.order_count, "order")}</td>
                    <td className="px-4 py-3 text-muted-foreground">{formatDateTime(p.last_ordered_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="customer-orders" className="space-y-3">
        <h2 id="customer-orders" className="text-lg font-semibold">All orders</h2>
        <ul className="divide-y rounded-lg border bg-white">
          {c.orders.map((order) => (
            <li key={order.id}>
              <Link to={`/admin/orders/${order.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-secondary/40">
                <span>
                  <span className="font-medium">{order.order_number}</span>
                  <span className="block text-xs text-muted-foreground">{formatDateTime(order.created_at)} · {order.total_units} units</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="tabular-nums text-sm">{formatINR(order.internal_value)}</span>
                  <StatusBadge status={order.status} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
