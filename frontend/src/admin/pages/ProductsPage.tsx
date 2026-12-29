import { useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Trash2 } from "lucide-react";
import { adminApi } from "../adminApi";
import { useAdminData, useAdminSession } from "../session";
import { useToast } from "../ui/Toast";
import { ConfirmDialog } from "../ui/Modal";
import { TextInput } from "../ui/Fields";
import { Pager } from "../components/Pager";
import { useAsync } from "@/lib/useAsync";
import { errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingLines } from "@/components/state/States";
import type { ProductRow } from "../types";

const LIMIT = 25;

export default function ProductsPage() {
  const { csrf } = useAdminSession();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [agency, setAgency] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState<"" | "true" | "false">("");
  const [offset, setOffset] = useState(0);
  const [toDelete, setToDelete] = useState<ProductRow | null>(null);
  const [busy, setBusy] = useState(false);
  const agencies = useAsync((signal) => adminApi.agencies(csrf, {}, signal), [csrf]);
  const categories = useAsync((signal) => adminApi.categories(csrf, {}, signal), [csrf]);
  const products = useAdminData(
    (token, signal) => adminApi.products(token, { q: q || undefined, agency_id: agency || undefined, category_id: category || undefined, is_active: status || undefined, limit: LIMIT, offset }, signal),
    [q, agency, category, status, offset],
  );

  async function toggle(product: ProductRow) {
    if (!csrf) return;
    try {
      await adminApi.updateProduct(csrf, product.id, { is_active: !product.is_active });
      toast.success(product.is_active ? "Product hidden from customers." : "Product is visible again.");
      products.retry();
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
  }

  async function remove() {
    if (!toDelete || !csrf) return;
    setBusy(true);
    try {
      await adminApi.deleteProduct(csrf, toDelete.id);
      toast.success("Product deleted.");
      products.retry();
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setBusy(false);
      setToDelete(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Products</h1>
          <p className="text-sm text-muted-foreground">Each product belongs to one agency. Its selling sizes are managed on the product page.</p>
        </div>
        <Button asChild><Link to="/admin/products/new"><Plus className="h-4 w-4" aria-hidden="true" /> New product</Link></Button>
      </div>
      <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
        <TextInput id="prod-search" type="search" placeholder="Search by product name" value={q} onChange={(e) => { setQ(e.target.value); setOffset(0); }} aria-label="Search products" />
        <select aria-label="Filter by agency" value={agency} onChange={(e) => { setAgency(e.target.value); setOffset(0); }} className="h-10 rounded-md border px-3 text-sm">
          <option value="">All agencies</option>
          {(agencies.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <select aria-label="Filter by category" value={category} onChange={(e) => { setCategory(e.target.value); setOffset(0); }} className="h-10 rounded-md border px-3 text-sm">
          <option value="">All categories</option>
          {(categories.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.parent_id ? `— ${c.name}` : c.name}</option>)}
        </select>
        <select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value as "" | "true" | "false"); setOffset(0); }} className="h-10 rounded-md border px-3 text-sm">
          <option value="">All statuses</option>
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </select>
      </div>

      {products.status === "loading" && <LoadingLines count={4} label="Loading products" />}
      {products.status === "error" && <ErrorState message={products.error} onRetry={products.retry} />}
      {products.status === "success" && products.data.total === 0 && <EmptyState title="No products found" description="Create a product, or change the search or filters." />}
      {products.status === "success" && products.data.items.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-lg border bg-white">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3">Product</th>
                  <th scope="col" className="px-4 py-3">Agency</th>
                  <th scope="col" className="px-4 py-3">Category</th>
                  <th scope="col" className="px-4 py-3 text-right">Sizes</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {products.data.items.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3"><Link to={`/admin/products/${p.id}`} className="font-medium hover:underline">{p.name}</Link>{p.brand_name && <span className="block text-xs text-muted-foreground">{p.brand_name}</span>}</td>
                    <td className="px-4 py-3">{p.agency_name}</td>
                    <td className="px-4 py-3">{p.subcategory_name ? `${p.category_name} › ${p.subcategory_name}` : p.category_name}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{p.variant_count}</td>
                    <td className="px-4 py-3">
                      <Badge variant={p.is_active ? "success" : "outline"}>{p.is_active ? "Active" : "Hidden"}</Badge>
                      {p.is_available&&!!p.units_available&&<span className="ml-2">{p.units_available} units</span>}{(!p.is_available || p.units_available===0) && <Badge variant="warning" className="ml-1">Out of stock</Badge>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="ghost" onClick={() => toggle(p)}>{p.is_active ? "Hide" : "Show"}<span className="sr-only"> {p.name}</span></Button>
                        <Button size="sm" variant="ghost" aria-label={`Delete ${p.name}`} onClick={() => setToDelete(p)}><Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager offset={offset} limit={LIMIT} total={products.data.total} onChange={setOffset} />
        </>
      )}

      <ConfirmDialog open={toDelete !== null} title="Delete product?" message={`${toDelete?.name ?? ""} and its sizes are removed only when no order and no price history refers to them. Otherwise hide it.`} confirmLabel="Delete product" destructive busy={busy} onConfirm={remove} onCancel={() => setToDelete(null)} />
    </div>
  );
}
