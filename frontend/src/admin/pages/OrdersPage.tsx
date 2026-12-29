import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { adminApi } from "../adminApi";
import { useAdminData } from "../session";
import { StatusBadge } from "../components/StatusBadge";
import { Pager } from "../components/Pager";
import { STATUS_OPTIONS } from "../status";
import { catalog } from "@/lib/catalog";
import { useAsync } from "@/lib/useAsync";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorState, EmptyState, LoadingLines } from "@/components/state/States";
import { countText, formatDateTime, formatINR } from "@/lib/format";

const LIMIT = 25;

export default function OrdersPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const status = params.get("status") ?? "";
  const agency = params.get("agency") ?? "";
  const dateFrom = params.get("from") ?? "";
  const dateTo = params.get("to") ?? "";
  const offset = Number(params.get("offset") ?? 0) || 0;

  // Search text is typed locally and applied on submit, so each keystroke does not reload the list.
  const [draft, setDraft] = useState(q);
  useEffect(() => setDraft(q), [q]);

  const agencies = useAsync((signal) => catalog.agencies(signal), []);
  const orders = useAdminData(
    (token, signal) =>
      adminApi.orders(
        token,
        {
          q: q || undefined,
          status: status || undefined,
          agency_id: agencies.data?.find((a) => a.slug === agency)?.id,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
          limit: LIMIT,
          offset,
        },
        signal,
      ),
    [q, status, agency, dateFrom, dateTo, offset, agencies.data],
  );

  function update(changes: Record<string, string>) {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
        if (!("offset" in changes)) next.delete("offset");
        return next;
      },
      { replace: true },
    );
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    update({ q: draft.trim() });
  }

  const hasFilters = Boolean(q || status || agency || dateFrom || dateTo);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Orders</h1>
        <p className="text-sm text-muted-foreground">Search by order number, shop name or mobile number.</p>
      </div>

      <form onSubmit={submitSearch} className="grid gap-3 rounded-lg border bg-white p-4 md:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))_auto] md:items-end" role="search">
        <div className="space-y-1">
          <label htmlFor="order-search" className="text-xs font-medium text-muted-foreground">Search</label>
          <Input id="order-search" type="search" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="ORD-000123, shop or mobile" />
        </div>
        <div className="space-y-1">
          <label htmlFor="filter-status" className="text-xs font-medium text-muted-foreground">Status</label>
          <select id="filter-status" value={status} onChange={(e) => update({ status: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="filter-agency" className="text-xs font-medium text-muted-foreground">Agency</label>
          <select id="filter-agency" value={agency} onChange={(e) => update({ agency: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
            <option value="">All agencies</option>
            {(agencies.data ?? []).map((a) => (
              <option key={a.id} value={a.slug}>{a.name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="filter-from" className="text-xs font-medium text-muted-foreground">From</label>
          <Input id="filter-from" type="date" value={dateFrom} onChange={(e) => update({ from: e.target.value })} />
        </div>
        <div className="space-y-1">
          <label htmlFor="filter-to" className="text-xs font-medium text-muted-foreground">To</label>
          <Input id="filter-to" type="date" value={dateTo} onChange={(e) => update({ to: e.target.value })} />
        </div>
        <div className="flex gap-2">
          <Button type="submit" variant="default">Search</Button>
          {hasFilters && (
            <Button type="button" variant="outline" onClick={() => setParams(new URLSearchParams(), { replace: true })}>Clear</Button>
          )}
        </div>
      </form>

      {orders.status === "loading" && <LoadingLines count={4} label="Loading orders" />}
      {orders.status === "error" && <ErrorState message={orders.error} onRetry={orders.retry} />}
      {orders.status === "success" && orders.data.total === 0 && (
        <EmptyState
          title={hasFilters ? "No orders match these filters" : "No orders yet"}
          description={hasFilters ? "Try a different search or clear the filters." : "Orders will appear here as shops place them."}
        />
      )}
      {orders.status === "success" && orders.data.items.length > 0 && (
        <>
          <p className="text-sm text-muted-foreground">{countText(orders.data.total, "order")}</p>
          <div className="overflow-x-auto rounded-lg border bg-white">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3">Order</th>
                  <th scope="col" className="px-4 py-3">Placed</th>
                  <th scope="col" className="px-4 py-3">Shop</th>
                  <th scope="col" className="px-4 py-3">Mobile</th>
                  <th scope="col" className="px-4 py-3 text-right">Items</th>
                  <th scope="col" className="px-4 py-3 text-right">Units</th>
                  <th scope="col" className="px-4 py-3 text-right">Internal value</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {orders.data.items.map((order) => (
                  <tr key={order.id} className="hover:bg-secondary/40">
                    <td className="px-4 py-3 font-medium">
                      <Link to={`/admin/orders/${order.id}`} className="hover:underline">{order.order_number}</Link>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{formatDateTime(order.created_at)}</td>
                    <td className="px-4 py-3">{order.shop_name}</td>
                    <td className="px-4 py-3 tabular-nums">{order.mobile}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{order.item_count}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{order.total_units}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">{formatINR(order.internal_value)}</td>
                    <td className="px-4 py-3"><StatusBadge status={order.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager offset={offset} limit={LIMIT} total={orders.data.total} onChange={(next) => update({ offset: String(next) })} />
        </>
      )}
    </div>
  );
}
