import { Link, useSearchParams } from "react-router-dom";
import { adminApi } from "../adminApi";
import { useAdminData } from "../session";
import { BarChart, type BarDatum } from "../components/BarChart";
import { HorizontalBars } from "../components/HorizontalBars";
import { StatCard } from "../components/StatCard";
import type { AgencyReport, AgencyReportRow, CustomerFrequencyRow, ReportSummary, SalesByDay, TopItem } from "../reportTypes";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/state/States";
import { countText, formatDateTime, formatINR, unitsText } from "@/lib/format";

const PRESETS = [
  { label: "Last 7 days", days: 7 },
  { label: "Last 30 days", days: 30 },
  { label: "Last 90 days", days: 90 },
  { label: "Last year", days: 365 },
];

/** Today's date in the business timezone, as YYYY-MM-DD. */
function businessToday(offsetDays = 0): string {
  const today = new Date(Date.now() + offsetDays * 86400000);
  return today.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function pct(value: number): string {
  return `${value.toFixed(1)}%`;
}

export default function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const dateTo = params.get("to") ?? businessToday();
  const dateFrom = params.get("from") ?? businessToday(-29);
  const range = { date_from: dateFrom, date_to: dateTo };

  const summary = useAdminData((token, signal) => adminApi.report<ReportSummary>(token, "summary", range, signal), [dateFrom, dateTo]);
  const sales = useAdminData((token, signal) => adminApi.report<SalesByDay>(token, "sales-by-day", range, signal), [dateFrom, dateTo]);
  const products = useAdminData((token, signal) => adminApi.report<{ items: TopItem[] }>(token, "top-items", { ...range, by: "product", limit: 8 }, signal), [dateFrom, dateTo]);
  const variants = useAdminData((token, signal) => adminApi.report<{ items: TopItem[] }>(token, "top-items", { ...range, by: "variant", limit: 8 }, signal), [dateFrom, dateTo]);
  const agencies = useAdminData((token, signal) => adminApi.report<AgencyReport>(token, "agencies", range, signal), [dateFrom, dateTo]);
  const customers = useAdminData((token, signal) => adminApi.report<{ customers: CustomerFrequencyRow[] }>(token, "customers", { ...range, limit: 10 }, signal), [dateFrom, dateTo]);

  function setRange(from: string, to: string) {
    setParams({ from, to }, { replace: true });
  }

  const activePreset = PRESETS.find((preset) => dateFrom === businessToday(-(preset.days - 1)) && dateTo === businessToday());

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Reports</h1>
          <p className="text-sm text-muted-foreground">
            {dateFrom} to {dateTo}. Calculated from stored orders. Cancelled orders are excluded from value, units and customers.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {PRESETS.map((preset) => (
            <Button
              key={preset.label}
              size="sm"
              variant={activePreset?.label === preset.label ? "default" : "outline"}
              aria-pressed={activePreset?.label === preset.label}
              onClick={() => setRange(businessToday(-(preset.days - 1)), businessToday())}
            >
              {preset.label}
            </Button>
          ))}
        </div>
      </div>

      <form className="flex flex-wrap items-end gap-3 rounded-lg border bg-white p-4" onSubmit={(e) => e.preventDefault()}>
        <div className="space-y-1">
          <label htmlFor="report-from" className="text-xs font-medium text-muted-foreground">From</label>
          <input id="report-from" type="date" value={dateFrom} onChange={(e) => setRange(e.target.value, dateTo)} className="h-10 rounded-md border border-input px-3 text-sm" />
        </div>
        <div className="space-y-1">
          <label htmlFor="report-to" className="text-xs font-medium text-muted-foreground">To</label>
          <input id="report-to" type="date" value={dateTo} onChange={(e) => setRange(dateFrom, e.target.value)} className="h-10 rounded-md border border-input px-3 text-sm" />
        </div>
        <p className="text-xs text-muted-foreground">Ranges can be up to three years. Dates use the business timezone.</p>
      </form>

      {summary.status === "loading" && <Skeleton className="h-40 w-full" />}
      {summary.status === "error" && <ErrorState message={summary.error} onRetry={summary.retry} />}
      {summary.status === "success" && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Internal order value" value={formatINR(summary.data.internal_order_value)} hint="Admin only. Active orders." />
            <StatCard label="Active orders" value={summary.data.active_orders} hint={`Average ${formatINR(summary.data.average_order_value)}`} />
            <StatCard label="Wholesale units" value={summary.data.wholesale_units} hint="Complete selling units" />
            <StatCard label="Repeat customers" value={pct(summary.data.repeat_rate_percent)} hint={`${summary.data.repeat_customers} of ${summary.data.ordering_customers} ordered more than once`} />
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Pending" value={summary.data.pending} />
            <StatCard label="Confirmed or dispatched" value={summary.data.confirmed + summary.data.dispatched} />
            <StatCard label="Completed" value={summary.data.completed} />
            <StatCard label="Cancelled" value={summary.data.cancelled} hint="Not in value or units" />
          </div>
        </>
      )}

      <section aria-labelledby="sales-heading" className="space-y-3 rounded-lg border bg-white p-4 md:p-6">
        <h2 id="sales-heading" className="text-lg font-semibold">Sales by day</h2>
        {sales.status === "loading" && <Skeleton className="h-56 w-full" />}
        {sales.status === "error" && <ErrorState message={sales.error} onRetry={sales.retry} />}
        {sales.status === "success" && (
          <>
            <BarChart
              title={`Internal order value per day from ${dateFrom} to ${dateTo}`}
              data={sales.data.days.map<BarDatum>((d) => ({
                label: d.date.slice(5),
                value: Number(d.value),
                detail: `${countText(d.order_count, "order")}, ${unitsText(d.units, "unit")}`,
              }))}
            />
            <details className="text-sm">
              <summary className="cursor-pointer text-primary">Show as a table</summary>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[420px] text-sm">
                  <thead className="text-left text-xs uppercase text-muted-foreground">
                    <tr>
                      <th scope="col" className="py-2">Date</th>
                      <th scope="col" className="py-2 text-right">Orders</th>
                      <th scope="col" className="py-2 text-right">Units</th>
                      <th scope="col" className="py-2 text-right">Internal value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {sales.data.days.map((d) => (
                      <tr key={d.date}>
                        <td className="py-2">{d.date}</td>
                        <td className="py-2 text-right tabular-nums">{d.order_count}</td>
                        <td className="py-2 text-right tabular-nums">{d.units}</td>
                        <td className="py-2 text-right tabular-nums">{formatINR(d.value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )}
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section aria-labelledby="products-heading" className="space-y-3 rounded-lg border bg-white p-4 md:p-6">
          <h2 id="products-heading" className="text-lg font-semibold">Most ordered products</h2>
          {products.status === "loading" && <Skeleton className="h-40 w-full" />}
          {products.status === "error" && <ErrorState message={products.error} onRetry={products.retry} />}
          {products.status === "success" && products.data.items.length === 0 && <EmptyState title="No orders in this period" />}
          {products.status === "success" && products.data.items.length > 0 && (
            <HorizontalBars
              rows={products.data.items.map((item, i) => ({
                key: `${item.agency_name}-${item.product_name}-${i}`,
                label: item.product_name,
                detail: `${item.agency_name}${item.brand_name ? ` · ${item.brand_name}` : ""}`,
                value: item.units,
                valueText: unitsText(item.units, "unit"),
              }))}
            />
          )}
        </section>

        <section aria-labelledby="variants-heading" className="space-y-3 rounded-lg border bg-white p-4 md:p-6">
          <h2 id="variants-heading" className="text-lg font-semibold">Most ordered sizes</h2>
          {variants.status === "loading" && <Skeleton className="h-40 w-full" />}
          {variants.status === "error" && <ErrorState message={variants.error} onRetry={variants.retry} />}
          {variants.status === "success" && variants.data.items.length === 0 && <EmptyState title="No orders in this period" />}
          {variants.status === "success" && variants.data.items.length > 0 && (
            <HorizontalBars
              rows={variants.data.items.map((item, i) => ({
                key: `${item.agency_name}-${item.product_name}-${item.variant_name}-${i}`,
                label: `${item.product_name} · ${item.variant_name}`,
                detail: `${item.agency_name} · ${item.pack_contents} · sold as ${item.sell_as}`,
                value: item.units,
                valueText: unitsText(item.units, item.sell_as ?? "unit"),
              }))}
            />
          )}
        </section>
      </div>

      <section aria-labelledby="agency-heading" className="space-y-3">
        <h2 id="agency-heading" className="text-lg font-semibold">Agency performance</h2>
        {agencies.status === "loading" && <Skeleton className="h-32 w-full" />}
        {agencies.status === "error" && <ErrorState message={agencies.error} onRetry={agencies.retry} />}
        {agencies.status === "success" && agencies.data.agencies.length === 0 && <EmptyState title="No agency sales in this period" />}
        {agencies.status === "success" && agencies.data.agencies.length > 0 && (
          <div className="overflow-x-auto rounded-lg border bg-white">
            <table className="w-full min-w-[620px] text-sm">
              <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3">Agency</th>
                  <th scope="col" className="px-4 py-3 text-right">Orders</th>
                  <th scope="col" className="px-4 py-3 text-right">Units</th>
                  <th scope="col" className="px-4 py-3 text-right">Internal value</th>
                  <th scope="col" className="px-4 py-3 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {agencies.data.agencies.map((row: AgencyReportRow) => (
                  <tr key={row.agency_id}>
                    <td className="px-4 py-3 font-medium">{row.agency_name}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.order_count}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.units}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatINR(row.value)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{pct(row.share_percent)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t font-semibold">
                <tr>
                  <th scope="row" className="px-4 py-3 text-left">Total</th>
                  <td colSpan={2} />
                  <td className="px-4 py-3 text-right tabular-nums">{formatINR(agencies.data.total_value)}</td>
                  <td className="px-4 py-3 text-right">100%</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">An order that contains items from two agencies is counted under both agencies. Their values still add up to the total.</p>
      </section>

      <section aria-labelledby="customers-heading" className="space-y-3">
        <h2 id="customers-heading" className="text-lg font-semibold">Customer order frequency</h2>
        {customers.status === "loading" && <Skeleton className="h-32 w-full" />}
        {customers.status === "error" && <ErrorState message={customers.error} onRetry={customers.retry} />}
        {customers.status === "success" && customers.data.customers.length === 0 && <EmptyState title="No customer orders in this period" />}
        {customers.status === "success" && customers.data.customers.length > 0 && (
          <div className="overflow-x-auto rounded-lg border bg-white">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3">Shop</th>
                  <th scope="col" className="px-4 py-3 text-right">Orders</th>
                  <th scope="col" className="px-4 py-3 text-right">Units</th>
                  <th scope="col" className="px-4 py-3 text-right">Internal value</th>
                  <th scope="col" className="px-4 py-3 text-right">Average days between orders</th>
                  <th scope="col" className="px-4 py-3">Last order</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {customers.data.customers.map((c) => (
                  <tr key={c.customer_id}>
                    <td className="px-4 py-3">
                      <Link to={`/admin/customers/${c.customer_id}`} className="font-medium hover:underline">{c.shop_name}</Link>
                      <span className="block text-xs text-muted-foreground">{c.mobile}</span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{c.order_count}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{c.units}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatINR(c.value)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{c.average_days_between_orders ?? "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground">{formatDateTime(c.last_order_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
