import {Photo} from "../components/Photo"
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Plus, Pencil, History, Trash2 } from "lucide-react";
import { adminApi } from "../adminApi";
import { useAdminSession } from "../session";
import { useToast } from "../ui/Toast";
import { ConfirmDialog } from "../ui/Modal";
import { Field, SelectInput, TextInput, TextArea, Check } from "../ui/Fields";
import { VariantForm, PriceHistory } from "../components/VariantForm";
import type { CategoryRow, ProductInput, ProductRow, VariantRow } from "../types";
import { errorMessage, httpStatusOf } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import { formatINR } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/state/States";

interface Form { gst_rate:string; agency_id: string; category_id: string; subcategory_id: string; brand_id: string; name: string; description: string; image_url: string; is_active: boolean; is_available: boolean; is_featured: boolean }
const BLANK: Form = { gst_rate:"5", agency_id: "", category_id: "", subcategory_id: "", brand_id: "", name: "", description: "", image_url: "", is_active: true, is_available: true, is_featured: false };

/** Create or edit a product, then manage its sizes below. */
export default function ProductEditPage() {
  const { id } = useParams();
  const isNew = !id || id === "new";
  const navigate = useNavigate();
  const { csrf } = useAdminSession();
  const toast = useToast();
  const [form, setForm] = useState<Form>(BLANK);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [imageCheck, setImageCheck] = useState<string | null>(null);
  const [variantDraft, setVariantDraft] = useState<{ variant: VariantRow | null } | null>(null);
  const [historyFor, setHistoryFor] = useState<VariantRow | null>(null);
  const [toDelete, setToDelete] = useState<VariantRow | null>(null);

  const agencies = useAsync((signal) => adminApi.agencies(csrf, {}, signal), [csrf]);
  const categories = useAsync((signal) => adminApi.categories(csrf, {}, signal), [csrf]);
  const brands = useAsync((signal) => adminApi.brands(csrf, { agency_id: form.agency_id || undefined }, signal), [csrf, form.agency_id]);
  const product = useAsync((signal) => (isNew ? Promise.resolve(null) : adminApi.product(csrf, id!, signal)), [id, csrf]);

  useEffect(() => {
    if (product.status === "success" && product.data) {
      const p = product.data as ProductRow & { variants: VariantRow[] };
      setForm({
        gst_rate:p.gst_rate??"5",agency_id: p.agency_id, category_id: p.category_id, subcategory_id: p.subcategory_id ?? "", brand_id: p.brand_id ?? "",
        name: p.name, description: p.description ?? "", image_url: p.image_url ?? "", is_active: p.is_active,
        is_available: p.is_available, is_featured: p.is_featured,
      });
    }
  }, [product.status, product.data]);

  const topLevel = (categories.data ?? []).filter((c: CategoryRow) => c.parent_id === null);
  const subcategories = (categories.data ?? []).filter((c: CategoryRow) => c.parent_id === form.category_id);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!csrf) return;
    if (!form.agency_id) return setError("Choose the agency that sells this product.");
    if (!form.category_id) return setError("Choose a category.");
    if (form.name.trim().length < 2) return setError("Enter the product name.");
    if(!/^\d{1,3}(\.\d{1,2})?$/.test(form.gst_rate)||+form.gst_rate>100)return setError("Enter GST between 0 and 100%.")
    const body: ProductInput = { gst_rate:form.gst_rate,
      agency_id: form.agency_id, category_id: form.category_id, subcategory_id: form.subcategory_id || null,
      brand_id: form.brand_id || null, name: form.name.trim(), description: form.description.trim() || null,
      image_url: form.image_url.trim() || null, is_active: form.is_active, is_available: form.is_available, is_featured: form.is_featured,
    };
    setSaving(true);
    setError(null);
    try {
      if (isNew) {
        const created = await adminApi.createProduct(csrf, body);
        toast.success("Product created. Now add its sizes.");
        navigate(`/admin/products/${created.id}`, { replace: true });
      } else {
        await adminApi.updateProduct(csrf, id!, body);
        toast.success("Product saved.");
        product.retry();
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function checkImage() {
    if (!csrf || !form.image_url.trim()) return;
    setImageCheck("Checking the image…");
    try {
      const url = new URL(form.image_url.trim(),location.origin);
      if (url.protocol !== "https:" && !form.image_url.startsWith("data:image/jpeg;") && !form.image_url.startsWith("/api/images/")) throw new Error("Choose an HTTPS image link.");
      const image = new Image();
      image.referrerPolicy = "no-referrer";
      image.src = url.href;
      await image.decode();
      setImageCheck("The image can be loaded.");
    } catch (cause) {
      setImageCheck(errorMessage(cause));
    }
  }

  async function removeVariant() {
    if (!toDelete || !csrf) return;
    try {
      await adminApi.deleteVariant(csrf, toDelete.id);
      toast.success("Size deleted.");
      product.retry();
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setToDelete(null);
    }
  }

  async function toggleVariant(variant: VariantRow) {
    if (!csrf) return;
    try {
      await adminApi.updateVariant(csrf, variant.id, { is_active: !variant.is_active });
      product.retry();
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
  }

  if (!isNew && product.status === "loading") return <Skeleton className="h-96 w-full" />;
  if (!isNew && product.status === "error") {
    return httpStatusOf(product.error) === 404 || product.httpStatus === 404
      ? <EmptyState title="Product not found" action={<Button asChild variant="outline"><Link to="/admin/products">Back to products</Link></Button>} />
      : <ErrorState message={product.error} onRetry={product.retry} />;
  }

  const variants = (product.status === "success" && product.data ? (product.data as { variants: VariantRow[] }).variants : []) as VariantRow[];

  return (
    <div className="space-y-8">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground"><Link to="/admin/products" className="hover:underline">Products</Link> <span aria-hidden="true">/</span> <span aria-current="page">{isNew ? "New product" : form.name || "Edit product"}</span></nav>

      <form onSubmit={save} className="grid gap-4 rounded-lg border bg-white p-4 md:grid-cols-2 md:p-6" noValidate>
        <h1 className="text-2xl font-bold md:col-span-2">{isNew ? "New product" : "Edit product"}</h1>
        <Field id="pf-agency" label="Agency">
          <SelectInput id="pf-agency" value={form.agency_id} onChange={(v) => setForm({ ...form, agency_id: v, brand_id: "" })} options={[{ value: "", label: "Choose an agency" }, ...(agencies.data ?? []).map((a) => ({ value: a.id, label: a.name }))]} />
        </Field>
        <Field id="pf-category" label="Category">
          <SelectInput id="pf-category" value={form.category_id} onChange={(v) => setForm({ ...form, category_id: v, subcategory_id: "" })} options={[{ value: "", label: "Choose a category" }, ...topLevel.map((c) => ({ value: c.id, label: c.name }))]} />
        </Field>
        <Field id="pf-sub" label="Subcategory (optional)">
          <SelectInput id="pf-sub" value={form.subcategory_id} disabled={!form.category_id} onChange={(v) => setForm({ ...form, subcategory_id: v })} options={[{ value: "", label: "None" }, ...subcategories.map((c) => ({ value: c.id, label: c.name }))]} />
        </Field>
        <Field id="pf-brand" label="Brand (optional)" hint="Only brands from the chosen agency are listed.">
          <SelectInput id="pf-brand" value={form.brand_id} disabled={!form.agency_id} onChange={(v) => setForm({ ...form, brand_id: v })} options={[{ value: "", label: "None" }, ...(brands.data ?? []).map((b) => ({ value: b.id, label: b.name }))]} />
        </Field>
        <Field id="pf-name" label="Product name"><TextInput id="pf-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field id="gst" label="GST (%)" hint="Default for this product on new invoices"><TextInput id="gst" type="number" min="0" max="100" step="0.01" value={form.gst_rate} onChange={e=>setForm({...form,gst_rate:e.target.value})}/></Field>
        <Field id="pf-desc" label="Description"><TextArea id="pf-desc" rows={4} value={form.description} onChange={(v) => setForm({ ...form, description: v })} maxLength={4000} /></Field>
        <div className="space-y-2 md:col-span-2">
          <Photo change={image_url=>setForm(f=>({...f,image_url}))}/>
          <Field id="pf-image" label="Image URL" hint="Or paste an HTTPS link. Save the product to publish the photo.">
            <div className="flex gap-2">
              <TextInput id="pf-image" value={form.image_url.startsWith("data:")?"":form.image_url} onChange={(e) => { setForm({ ...form, image_url: e.target.value }); setImageCheck(null); }} />
              <Button type="button" variant="outline" onClick={checkImage} disabled={!form.image_url.trim()}>Check image</Button>
            </div>
          </Field>
          {imageCheck && <p className="text-sm" role="status">{imageCheck}</p>}
          {form.image_url && <img key={form.image_url} referrerPolicy="no-referrer" src={form.image_url} alt="Preview of the product image" className="h-32 w-32 rounded-md border object-contain bg-white" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />}
        </div>
        <div className="flex flex-wrap gap-4 md:col-span-2">
          <Check id="pf-active" label="Visible to customers" checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} />
          <Check id="pf-avail" label="Allow orders when stocked" checked={form.is_available} onChange={(v) => setForm({ ...form, is_available: v })} />
          <Check id="pf-featured" label="Featured product" checked={form.is_featured} onChange={(v) => setForm({ ...form, is_featured: v })} />
        </div>
        {error && <div className="md:col-span-2"><Alert tone="error">{error}</Alert></div>}
        <div className="flex justify-end gap-2 md:col-span-2">
          <Button type="button" variant="outline" onClick={() => navigate("/admin/products")}>Back to products</Button>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : isNew ? "Create product" : "Save product"}</Button>
        </div>
      </form>

      {!isNew && (
        <section aria-labelledby="sizes" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="sizes" className="text-xl font-semibold">Sizes and wholesale prices</h2>
              <p className="text-sm text-muted-foreground">Each size is sold in whole selling units. A price change is recorded in its history.</p>
            </div>
            <Button onClick={() => setVariantDraft({ variant: null })}><Plus className="h-4 w-4" aria-hidden="true" /> Add a size</Button>
          </div>
          {variants.length === 0 ? (
            <EmptyState title="No sizes yet" description="Add the first size, for example a 1 L pouch sold as a box." />
          ) : (
            <div className="overflow-x-auto rounded-lg border bg-white">
              <table className="w-full min-w-[680px] text-sm">
                <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr><th scope="col" className="px-4 py-3">Size</th><th scope="col" className="px-4 py-3">Sold as</th><th scope="col" className="px-4 py-3">Pack</th><th scope="col" className="px-4 py-3 text-right">Price per unit</th><th scope="col" className="px-4 py-3">Stock / offer</th><th>Status</th><th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th></tr>
                </thead>
                <tbody className="divide-y">
                  {variants.map((v) => (
                    <tr key={v.id}>
                      <td className="px-4 py-3 font-medium">{v.name}</td>
                      <td className="px-4 py-3">{v.sell_as}</td>
                      <td className="px-4 py-3">{v.pack_contents}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatINR(v.unit_price)}</td>
                      <td className="px-4 py-3">{v.stock??0} {v.offer&&(v.offer.percent?v.offer.percent+"% off":"Buy "+v.offer.buy+" get "+v.offer.free)}</td><td className="px-4 py-3"><Badge variant={v.is_active ? "success" : "outline"}>{v.is_active ? "Active" : "Inactive"}</Badge></td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="outline" aria-label={`Edit ${v.name}`} onClick={() => setVariantDraft({ variant: v })}><Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit<span className="sr-only"> {v.name}</span></Button>
                          <Button size="sm" variant="ghost" aria-label={`History ${v.name}`} onClick={() => setHistoryFor(v)}><History className="h-3.5 w-3.5" aria-hidden="true" /> History<span className="sr-only"> {v.name}</span></Button>
                          <Button size="sm" variant="ghost" onClick={() => toggleVariant(v)}>{v.is_active ? "Deactivate" : "Activate"}<span className="sr-only"> {v.name}</span></Button>
                          <Button size="sm" variant="ghost" aria-label={`Delete ${v.name}`} onClick={() => setToDelete(v)}><Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" /></Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {!isNew && variantDraft && (
        <VariantForm productId={id!} variant={variantDraft.variant} open onClose={() => setVariantDraft(null)} onSaved={() => product.retry()} />
      )}
      <PriceHistory variant={historyFor} open={historyFor !== null} onClose={() => setHistoryFor(null)} />
      <ConfirmDialog open={toDelete !== null} title="Delete this size?" message={`${toDelete?.name ?? ""} can only be deleted when no order and no price history refers to it. Otherwise deactivate it.`} confirmLabel="Delete size" destructive onConfirm={removeVariant} onCancel={() => setToDelete(null)} />
    </div>
  );
}
