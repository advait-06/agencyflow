import { useState, type FormEvent } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { adminApi } from "../adminApi";
import { useAdminData, useAdminSession } from "../session";
import { useToast } from "../ui/Toast";
import { ConfirmDialog, Modal } from "../ui/Modal";
import { Field, SelectInput, TextInput, TextArea, Check } from "../ui/Fields";
import type { BrandRow } from "../types";
import { errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { EmptyState, ErrorState, LoadingLines } from "@/components/state/States";
import { useAsync } from "@/lib/useAsync";

interface Draft { id?: string; agency_id: string; name: string; description: string; logo_url: string; is_active: boolean }

export default function BrandsPage() {
  const { csrf } = useAdminSession();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [agencyFilter, setAgencyFilter] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<BrandRow | null>(null);
  const agencies = useAsync((signal) => adminApi.agencies(csrf, {}, signal), [csrf]);
  const brands = useAdminData((token, signal) => adminApi.brands(token, { q: q || undefined, agency_id: agencyFilter || undefined }, signal), [q, agencyFilter]);
  const agencyName = (id: string) => agencies.data?.find((a) => a.id === id)?.name ?? "";

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !csrf) return;
    if (!draft.agency_id) return setFormError("Choose the agency that sells this brand.");
    if (draft.name.trim().length < 2) return setFormError("Enter the brand name.");
    setSaving(true);
    setFormError(null);
    const body = { agency_id: draft.agency_id, name: draft.name.trim(), description: draft.description.trim() || null, logo_url: draft.logo_url.trim() || null, is_active: draft.is_active };
    try {
      if (draft.id) await adminApi.updateBrand(csrf, draft.id, body);
      else await adminApi.createBrand(csrf, body);
      toast.success(draft.id ? "Brand updated." : "Brand created.");
      setDraft(null);
      brands.retry();
    } catch (cause) {
      setFormError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!toDelete || !csrf) return;
    setSaving(true);
    try {
      await adminApi.deleteBrand(csrf, toDelete.id);
      toast.success("Brand deleted.");
      brands.retry();
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setSaving(false);
      setToDelete(null);
    }
  }

  async function toggle(brand: BrandRow) {
    if (!csrf) return;
    try {
      await adminApi.updateBrand(csrf, brand.id, { is_active: !brand.is_active });
      brands.retry();
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Brands</h1>
          <p className="text-sm text-muted-foreground">Brands belong to one agency. Products can only use a brand from their own agency.</p>
        </div>
        <Button onClick={() => { setDraft({ agency_id: agencyFilter, name: "", description: "", logo_url: "", is_active: true }); setFormError(null); }}>
          <Plus className="h-4 w-4" aria-hidden="true" /> New brand
        </Button>
      </div>
      <div className="flex flex-wrap gap-3">
        <TextInput id="brand-search" type="search" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" aria-label="Search brands" />
        <select aria-label="Filter by agency" value={agencyFilter} onChange={(e) => setAgencyFilter(e.target.value)} className="h-10 rounded-md border px-3 text-sm">
          <option value="">All agencies</option>
          {(agencies.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </div>

      {brands.status === "loading" && <LoadingLines count={3} label="Loading brands" />}
      {brands.status === "error" && <ErrorState message={brands.error} onRetry={brands.retry} />}
      {brands.status === "success" && brands.data.length === 0 && <EmptyState title="No brands found" description="Create a brand, or change the filters." />}
      {brands.status === "success" && brands.data.length > 0 && (
        <div className="overflow-x-auto rounded-lg border bg-white">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr><th scope="col" className="px-4 py-3">Brand</th><th scope="col" className="px-4 py-3">Agency</th><th scope="col" className="px-4 py-3">Status</th><th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody className="divide-y">
              {brands.data.map((brand) => (
                <tr key={brand.id}>
                  <td className="px-4 py-3 font-medium">{brand.name}</td>
                  <td className="px-4 py-3">{agencyName(brand.agency_id)}</td>
                  <td className="px-4 py-3"><Badge variant={brand.is_active ? "success" : "outline"}>{brand.is_active ? "Active" : "Inactive"}</Badge></td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => { setDraft({ id: brand.id, agency_id: brand.agency_id, name: brand.name, description: brand.description ?? "", logo_url: brand.logo_url ?? "", is_active: brand.is_active }); setFormError(null); }}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit<span className="sr-only"> {brand.name}</span>
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => toggle(brand)}>{brand.is_active ? "Deactivate" : "Activate"}<span className="sr-only"> {brand.name}</span></Button>
                      <Button size="sm" variant="ghost" aria-label={`Delete ${brand.name}`} onClick={() => setToDelete(brand)}><Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" /></Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={draft !== null} title={draft?.id ? "Edit brand" : "New brand"} onClose={() => setDraft(null)}>
        {draft && (
          <form onSubmit={save} className="space-y-4" noValidate>
            <Field id="br-agency" label="Agency">
              <SelectInput id="br-agency" value={draft.agency_id} onChange={(v) => setDraft({ ...draft, agency_id: v })} options={[{ value: "", label: "Choose an agency" }, ...(agencies.data ?? []).map((a) => ({ value: a.id, label: a.name }))]} />
            </Field>
            <Field id="br-name" label="Brand name"><TextInput id="br-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field id="br-desc" label="Description"><TextArea id="br-desc" value={draft.description} onChange={(v) => setDraft({ ...draft, description: v })} maxLength={4000} /></Field>
            <Field id="br-logo" label="Logo image URL" hint="Must start with https:// (or http://)."><TextInput id="br-logo" value={draft.logo_url} onChange={(e) => setDraft({ ...draft, logo_url: e.target.value })} /></Field>
            <Check id="br-active" label="Active" checked={draft.is_active} onChange={(v) => setDraft({ ...draft, is_active: v })} />
            {formError && <Alert tone="error">{formError}</Alert>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDraft(null)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save brand"}</Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog open={toDelete !== null} title="Delete brand?" message={`${toDelete?.name ?? ""} can only be deleted when no product uses it. Otherwise deactivate it.`} confirmLabel="Delete brand" destructive busy={saving} onConfirm={remove} onCancel={() => setToDelete(null)} />
    </div>
  );
}
