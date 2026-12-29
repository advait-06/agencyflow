import { useState, type FormEvent } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { adminApi } from "../adminApi";
import { useAdminData, useAdminSession } from "../session";
import { useToast } from "../ui/Toast";
import { ConfirmDialog, Modal } from "../ui/Modal";
import { Field, TextInput, TextArea, Check } from "../ui/Fields";
import type { AgencyRow } from "../types";
import { errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { EmptyState, ErrorState, LoadingLines } from "@/components/state/States";

interface Draft { id?: string; name: string; description: string; logo_url: string; is_active: boolean }
const EMPTY: Draft = { name: "", description: "", logo_url: "", is_active: true };

export default function AgenciesPage() {
  const { csrf } = useAdminSession();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"" | "true" | "false">("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<AgencyRow | null>(null);
  const agencies = useAdminData((token, signal) => adminApi.agencies(token, { q: q || undefined, is_active: status || undefined }, signal), [q, status]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !csrf) return;
    if (draft.name.trim().length < 2) return setFormError("Enter the agency name.");
    setSaving(true);
    setFormError(null);
    const body = { name: draft.name.trim(), description: draft.description.trim() || null, logo_url: draft.logo_url.trim() || null, is_active: draft.is_active };
    try {
      if (draft.id) await adminApi.updateAgency(csrf, draft.id, body);
      else await adminApi.createAgency(csrf, body);
      toast.success(draft.id ? "Agency updated." : "Agency created.");
      setDraft(null);
      agencies.retry();
    } catch (cause) {
      setFormError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function toggle(agency: AgencyRow) {
    if (!csrf) return;
    try {
      await adminApi.updateAgency(csrf, agency.id, { is_active: !agency.is_active });
      toast.success(agency.is_active ? `${agency.name} is now hidden from customers.` : `${agency.name} is active again.`);
      agencies.retry();
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
  }

  async function remove() {
    if (!toDelete || !csrf) return;
    setSaving(true);
    try {
      await adminApi.deleteAgency(csrf, toDelete.id);
      toast.success("Agency deleted.");
      setToDelete(null);
      agencies.retry();
    } catch (cause) {
      toast.error(errorMessage(cause));
      setToDelete(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Agencies</h1>
          <p className="text-sm text-muted-foreground">The businesses whose products you sell. Deactivate an agency to hide it without losing its history.</p>
        </div>
        <Button onClick={() => { setDraft(EMPTY); setFormError(null); }}><Plus className="h-4 w-4" aria-hidden="true" /> New agency</Button>
      </div>
      <div className="flex flex-wrap gap-3">
        <TextInput id="agency-search" type="search" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" aria-label="Search agencies" />
        <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value as "" | "true" | "false")} className="h-10 rounded-md border px-3 text-sm">
          <option value="">All statuses</option>
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </select>
      </div>

      {agencies.status === "loading" && <LoadingLines count={3} label="Loading agencies" />}
      {agencies.status === "error" && <ErrorState message={agencies.error} onRetry={agencies.retry} />}
      {agencies.status === "success" && agencies.data.length === 0 && (
        <EmptyState title="No agencies found" description="Create an agency, or change the search or filter." />
      )}
      {agencies.status === "success" && agencies.data.length > 0 && (
        <div className="overflow-x-auto rounded-lg border bg-white">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr><th scope="col" className="px-4 py-3">Name</th><th scope="col" className="px-4 py-3">Status</th><th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody className="divide-y">
              {agencies.data.map((agency) => (
                <tr key={agency.id}>
                  <td className="px-4 py-3"><span className="font-medium">{agency.name}</span><span className="block text-xs text-muted-foreground">{agency.slug}</span></td>
                  <td className="px-4 py-3"><Badge variant={agency.is_active ? "success" : "outline"}>{agency.is_active ? "Active" : "Inactive"}</Badge></td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => { setDraft({ id: agency.id, name: agency.name, description: agency.description ?? "", logo_url: agency.logo_url ?? "", is_active: agency.is_active }); setFormError(null); }}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit<span className="sr-only"> {agency.name}</span>
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => toggle(agency)}>{agency.is_active ? "Deactivate" : "Activate"}<span className="sr-only"> {agency.name}</span></Button>
                      <Button size="sm" variant="ghost" aria-label={`Delete ${agency.name}`} onClick={() => setToDelete(agency)}><Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" /></Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={draft !== null} title={draft?.id ? "Edit agency" : "New agency"} onClose={() => setDraft(null)}>
        {draft && (
          <form onSubmit={save} className="space-y-4" noValidate>
            <Field id="ag-name" label="Name">
              <TextInput id="ag-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </Field>
            <Field id="ag-desc" label="Description" hint="Shown on the agency's storefront page.">
              <TextArea id="ag-desc" value={draft.description} onChange={(v) => setDraft({ ...draft, description: v })} maxLength={4000} />
            </Field>
            <Field id="ag-logo" label="Logo image URL" hint="Must start with https:// (or http://).">
              <TextInput id="ag-logo" value={draft.logo_url} onChange={(e) => setDraft({ ...draft, logo_url: e.target.value })} />
            </Field>
            <Check id="ag-active" label="Active (visible to customers)" checked={draft.is_active} onChange={(v) => setDraft({ ...draft, is_active: v })} />
            {formError && <Alert tone="error">{formError}</Alert>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDraft(null)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save agency"}</Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={toDelete !== null}
        title="Delete agency?"
        message={`${toDelete?.name ?? ""} will be removed permanently. This is only possible when it has no products, brands or orders. Otherwise deactivate it instead.`}
        confirmLabel="Delete agency"
        destructive
        busy={saving}
        onConfirm={remove}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
