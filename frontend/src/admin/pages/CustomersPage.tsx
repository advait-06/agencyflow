import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { adminApi } from "../adminApi";
import { useAdminData } from "../session";
import { Pager } from "../components/Pager";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorState, EmptyState, LoadingLines } from "@/components/state/States";
import { countText, formatDateTime, formatINR } from "@/lib/format";

const LIMIT = 25;

export default function CustomersPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const offset = Number(params.get("offset") ?? 0) || 0;
  const [draft, setDraft] = useState(q);
  useEffect(() => setDraft(q), [q]);

  const customers = useAdminData(
    (token, signal) => adminApi.customers(token, { q: q || undefined, limit: LIMIT, offset }, signal),
    [q, offset],
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setParams(draft.trim() ? { q: draft.trim() } : {}, { replace: true });
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Customers</h1>
        <p className="text-sm text-muted-foreground">One customer per mobile number. Totals exclude cancelled orders.</p>
      </div>
      <form onSubmit={submit} role="search" className="flex max-w-xl gap-2">
        <label htmlFor="customer-search" className="sr-only">Search customers</label>
        <Input id="customer-search" type="search" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Shop name or mobile number" />
        <Button type="submit">Search</Button>
      </form>

      {customers.status === "loading" && <LoadingLines count={4} label="Loading customers" />}
      {customers.status === "error" && <ErrorState message={customers.error} onRetry={customers.retry} />}
      {customers.status === "success" && customers.data.total === 0 && (
        <EmptyState title={q ? "No customers match" : "No customers yet"} description={q ? "Try a different name or number." : "Shops appear here after their first order."} />
      )}
      {customers.status === "success" && customers.data.items.length > 0 && (
        <>
          <p className="text-sm text-muted-foreground">{countText(customers.data.total, "customer")}</p>
          <div className="overflow-x-auto rounded-lg border bg-white">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3">Shop</th>
                  <th scope="col" className="px-4 py-3">Mobile</th>
                  <th scope="col" className="px-4 py-3 text-right">Active orders</th>
                  <th scope="col" className="px-4 py-3 text-right">Cancelled</th>
                  <th scope="col" className="px-4 py-3 text-right">Units</th>
                  <th scope="col" className="px-4 py-3 text-right">Internal value</th>
                  <th scope="col" className="px-4 py-3">Last order</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {customers.data.items.map((c) => (
                  <tr key={c.id} className="hover:bg-secondary/40">
                    <td className="px-4 py-3 font-medium">
                      <Link to={`/admin/customers/${c.id}`} className="hover:underline">{c.shop_name}</Link>
                    </td>
                    <td className="px-4 py-3 tabular-nums">{c.mobile}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{c.active_order_count}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{c.cancelled_count}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{c.active_units}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">{formatINR(c.active_value)}</td>
                    <td className="px-4 py-3 text-muted-foreground">{c.last_order_at ? formatDateTime(c.last_order_at) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager offset={offset} limit={LIMIT} total={customers.data.total} onChange={(next) => setParams((p) => { const n = new URLSearchParams(p); n.set("offset", String(next)); return n; }, { replace: true })} />
        </>
      )}
    </div>
  );
}
