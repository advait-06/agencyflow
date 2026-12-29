import { useState, type FormEvent } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { adminApi } from "../adminApi";
import { useAdminData, useAdminSession } from "../session";
import { useToast } from "../ui/Toast";
import { ConfirmDialog, Modal } from "../ui/Modal";
import { Field, SelectInput, TextInput, TextArea, Check } from "../ui/Fields";
import type { CategoryRow } from "../types";
import { errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { EmptyState, ErrorState, LoadingLines } from "@/components/state/States";

interface Draft { id?: string; name: string; description: string; parent_id: string; sort_order: number; is_active: boolean }

export default function CategoriesPage() {
  const { csrf } = useAdminSession();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<CategoryRow | null>(null);
  const categories = useAdminData((token, signal) => adminApi.categories(token, { q: q || undefined }, signal), [q]);
  const all = categories.status === "success" ? categories.data : [];
  const topLevel = all.filter((c) => c.parent_id === null);
  const nameOf = (id: string | null) => all.find((c) => c.id === id)?.name ?? "";

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !csrf) return;
    if (draft.name.trim().length < 2) return setFormError("Enter the category name.");
    setSaving(true);
    setFormError(null);
    const body = { name: draft.name.trim(), description: draft.description.trim() || null, parent_id: draft.parent_id || null, sort_order: draft.sort_order, is_active: draft.is_active };
    try {
      if (draft.id) await adminApi.updateCategory(csrf, draft.id, body);
      else await adminApi.createCategory(csrf, body);
      toast.success(draft.id ? "Category updated." : "Category created.");
      setDraft(null);
      categories.retry();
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
      await adminApi.deleteCategory(csrf, toDelete.id);
      toast.success("Category deleted.");
      categories.retry();
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setSaving(false);
      setToDelete(null);
    }
  }

  async function toggle(category: CategoryRow) {
    if (!csrf) return;
    try {
      await adminApi.updateCategory(csrf, category.id, { is_active: !category.is_active });
      categories.retry();
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Categories</h1>
          <p className="text-sm text-muted-foreground">Two levels: a category, and subcategories inside it. Deeper levels are not supported.</p>
        </div>
        <Button onClick={() => { setDraft({ name: "", description: "", parent_id: "", sort_order: 0, is_active: true }); setFormError(null); }}>
          <Plus className="h-4 w-4" aria-hidden="true" /> New category
        </Button>
      </div>
      <TextInput id="cat-search" type="search" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" aria-label="Search categories" />

      {categories.status === "loading" && <LoadingLines count={3} label="Loading categories" />}
      {categories.status === "error" && <ErrorState message={categories.error} onRetry={categories.retry} />}
      {categories.status === "success" && all.length === 0 && <EmptyState title="No categories yet" description="Create a category to start organising products." />}
      {categories.status === "success" && all.length > 0 && (
        <div className="overflow-x-auto rounded-lg border bg-white">
          <table className="w-full min-w-[600px] text-sm">
            <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr><th scope="col" className="px-4 py-3">Name</th><th scope="col" className="px-4 py-3">Level</th><th scope="col" className="px-4 py-3">Status</th><th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody className="divide-y">
              {[...topLevel, ...all.filter((c) => c.parent_id !== null)].map((category) => (
                <tr key={category.id}>
                  <td className="px-4 py-3">
                    <span className={category.parent_id ? "pl-6 font-normal" : "font-medium"}>{category.name}</span>
                    {category.description && <span className="block pl-6 text-xs text-muted-foreground">{category.description}</span>}
                  </td>
                  <td className="px-4 py-3">{category.parent_id ? `Subcategory of ${nameOf(category.parent_id)}` : "Category"}</td>
                  <td className="px-4 py-3"><Badge variant={category.is_active ? "success" : "outline"}>{category.is_active ? "Active" : "Inactive"}</Badge></td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => { setDraft({ id: category.id, name: category.name, description: category.description ?? "", parent_id: category.parent_id ?? "", sort_order: category.sort_order, is_active: category.is_active }); setFormError(null); }}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit<span className="sr-only"> {category.name}</span>
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => toggle(category)}>{category.is_active ? "Deactivate" : "Activate"}<span className="sr-only"> {category.name}</span></Button>
                      <Button size="sm" variant="ghost" aria-label={`Delete ${category.name}`} onClick={() => setToDelete(category)}><Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" /></Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={draft !== null} title={draft?.id ? "Edit category" : "New category"} onClose={() => setDraft(null)}>
        {draft && (
          <form onSubmit={save} className="space-y-4" noValidate>
            <Field id="cat-name" label="Name"><TextInput id="cat-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field id="cat-desc" label="Description"><TextArea id="cat-desc" value={draft.description} onChange={(v) => setDraft({ ...draft, description: v })} maxLength={1000} /></Field>
            <Field id="cat-parent" label="Parent category" hint="Leave as 'None' to create a top-level category. Choose one to create a subcategory.">
              <SelectInput id="cat-parent" value={draft.parent_id} onChange={(v) => setDraft({ ...draft, parent_id: v })} options={[{ value: "", label: "None (top-level)" }, ...topLevel.filter((c) => c.id !== draft.id).map((c) => ({ value: c.id, label: c.name }))]} />
            </Field>
            <Field id="cat-sort" label="Display order"><TextInput id="cat-sort" type="number" min={0} value={String(draft.sort_order)} onChange={(e) => setDraft({ ...draft, sort_order: Number(e.target.value) || 0 })} /></Field>
            <Check id="cat-active" label="Active" checked={draft.is_active} onChange={(v) => setDraft({ ...draft, is_active: v })} />
            {formError && <Alert tone="error">{formError}</Alert>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDraft(null)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save category"}</Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog open={toDelete !== null} title="Delete category?" message={`${toDelete?.name ?? ""} can only be deleted when it has no subcategories and no products. Otherwise deactivate it.`} confirmLabel="Delete category" destructive busy={saving} onConfirm={remove} onCancel={() => setToDelete(null)} />
    </div>
  );
}
