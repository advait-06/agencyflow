import { useState } from "react";
import { Link } from "react-router-dom";
import { History, Pencil } from "lucide-react";
import { adminApi } from "../adminApi";
import { useAdminData, useAdminSession } from "../session";
import { useToast } from "../ui/Toast";
import { TextInput } from "../ui/Fields";
import { Pager } from "../components/Pager";
import { VariantForm, PriceHistory } from "../components/VariantForm";
import { errorMessage } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingLines } from "@/components/state/States";
import type { VariantRow } from "../types";

const LIMIT = 50;

/** Every selling size across all products, for reviewing and changing wholesale prices in one place. */
export default function VariantsPage() {
  const { csrf } = useAdminSession();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"" | "true" | "false">("");
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState<{ productId: string; variant: VariantRow } | null>(null);
  const [historyFor, setHistoryFor] = useState<{ id: string; name: string } | null>(null);
  const variants = useAdminData((token, signal) => adminApi.allVariants(token, { q: q || undefined, is_active: status || undefined, limit: LIMIT, offset }, signal), [q, status, offset]);

  async function toggle(id: string, active: boolean) {
    if (!csrf) return;
    try {
      await adminApi.updateVariant(csrf, id, { is_active: !active });
      variants.retry();
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Product variants</h1>
        <p className="text-sm text-muted-foreground">Every selling size across all products. Open a product to add sizes.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <TextInput id="var-search" type="search" placeholder="Search by size, pack or product" value={q} onChange={(e) => { setQ(e.target.value); setOffset(0); }} className="max-w-sm" aria-label="Search variants" />
        <select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value as "" | "true" | "false"); setOffset(0); }} className="h-10 rounded-md border px-3 text-sm">
          <option value="">All statuses</option>
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </select>
      </div>

      {variants.status === "loading" && <LoadingLines count={4} label="Loading sizes" />}
      {variants.status === "error" && <ErrorState message={variants.error} onRetry={variants.retry} />}
      {variants.status === "success" && variants.data.total === 0 && <EmptyState title="No sizes found" description="Add sizes from a product's page." />}
      {variants.status === "success" && variants.data.items.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-lg border bg-white">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr><th scope="col" className="px-4 py-3">Product</th><th scope="col" className="px-4 py-3">Size</th><th scope="col" className="px-4 py-3">Sold as</th><th scope="col" className="px-4 py-3">Pack</th><th scope="col" className="px-4 py-3 text-right">Price per unit</th><th scope="col" className="px-4 py-3">Status</th><th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody className="divide-y">
                {variants.data.items.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3"><Link to={`/admin/products/${row.product_id}`} className="font-medium hover:underline">{row.product_name}</Link><span className="block text-xs text-muted-foreground">{row.agency_name}</span></td>
                    <td className="px-4 py-3">{row.name}</td>
                    <td className="px-4 py-3">{row.sell_as}</td>
                    <td className="px-4 py-3">{row.pack_contents}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">{formatINR(row.unit_price)}</td>
                    <td className="px-4 py-3"><Badge variant={row.is_active ? "success" : "outline"}>{row.is_active ? "Active" : "Inactive"}</Badge></td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="outline" onClick={async () => {
                          const full = await adminApi.product(csrf, row.product_id).catch(() => null);
                          const found = full?.variants.find((v) => v.id === row.id);
                          if (found) setEditing({ productId: row.product_id, variant: found });
                        }}><Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit price<span className="sr-only"> {row.name}</span></Button>
                        <Button size="sm" variant="ghost" onClick={() => setHistoryFor({ id: row.id, name: row.name })}><History className="h-3.5 w-3.5" aria-hidden="true" /> History<span className="sr-only"> {row.name}</span></Button>
                        <Button size="sm" variant="ghost" onClick={() => toggle(row.id, row.is_active)}>{row.is_active ? "Deactivate" : "Activate"}<span className="sr-only"> {row.name}</span></Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager offset={offset} limit={LIMIT} total={variants.data.total} onChange={setOffset} />
        </>
      )}

      {editing && <VariantForm productId={editing.productId} variant={editing.variant} open onClose={() => setEditing(null)} onSaved={() => variants.retry()} />}
      <PriceHistory variant={historyFor} open={historyFor !== null} onClose={() => setHistoryFor(null)} />
    </div>
  );
}
