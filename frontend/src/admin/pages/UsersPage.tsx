import { useState, type FormEvent } from "react";
import { Plus, KeyRound, LogOut } from "lucide-react";
import { adminApi } from "../adminApi";
import { useAdminData, useAdminSession } from "../session";
import { useToast } from "../ui/Toast";
import { ConfirmDialog, Modal } from "../ui/Modal";
import { Field, SelectInput, TextInput } from "../ui/Fields";
import { RequireRole } from "../components/RequireRole";
import { errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { EmptyState, ErrorState, LoadingLines } from "@/components/state/States";
import type { AdminUser } from "../types";

const ROLE_OPTIONS = [{ value: "admin", label: "Admin" }, { value: "super_admin", label: "Super admin" }];

export default function UsersPage() {
  return (
    <RequireRole role="super_admin">
      <UsersContent />
    </RequireRole>
  );
}

function UsersContent() {
  const { csrf, user: me } = useAdminSession();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ email: "", display_name: "", password: "", role: "admin" as "admin" | "super_admin" });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [passwordFor, setPasswordFor] = useState<AdminUser | null>(null);
  const [tempPassword, setTempPassword] = useState("");
  const [revokeFor, setRevokeFor] = useState<AdminUser | null>(null);
  const users = useAdminData((token, signal) => adminApi.users(token, { q: q || undefined }, signal), [q]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!csrf) return;
    setSaving(true);
    setFormError(null);
    try {
      await adminApi.createUser(csrf, { ...form, email: form.email.trim(), display_name: form.display_name.trim() });
      toast.success("Administrator account created. Share the temporary password securely and ask them to change it.");
      setCreating(false);
      setForm({ email: "", display_name: "", password: "", role: "admin" });
      users.retry();
    } catch (cause) {
      setFormError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function changeRole(target: AdminUser, role: string) {
    if (!csrf) return;
    try {
      await adminApi.updateUser(csrf, target.id, { role: role as "admin" | "super_admin" });
      toast.success(`${target.display_name} is now ${role === "super_admin" ? "a super admin" : "an admin"}.`);
      users.retry();
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
  }

  async function toggleActive(target: AdminUser) {
    if (!csrf) return;
    try {
      await adminApi.updateUser(csrf, target.id, { is_active: !target.is_active });
      toast.success(target.is_active ? `${target.display_name} has been disabled and signed out.` : `${target.display_name} can sign in again.`);
      users.retry();
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
  }

  async function setPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!csrf || !passwordFor) return;
    setSaving(true);
    try {
      await adminApi.setUserPassword(csrf, passwordFor.id, tempPassword);
      toast.success("Temporary password set. Their other sessions have been signed out.");
      setPasswordFor(null);
      setTempPassword("");
    } catch (cause) {
      setFormError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function revoke() {
    if (!csrf || !revokeFor) return;
    setSaving(true);
    try {
      const result = await adminApi.revokeUserSessions(csrf, revokeFor.id);
      toast.success(`${result.revoked} session(s) signed out.`);
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setSaving(false);
      setRevokeFor(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Administrator accounts</h1>
          <p className="text-sm text-muted-foreground">Super admins manage accounts and roles. You cannot change your own role or disable yourself.</p>
        </div>
        <Button onClick={() => { setCreating(true); setFormError(null); }}><Plus className="h-4 w-4" aria-hidden="true" /> New administrator</Button>
      </div>
      <TextInput id="user-search" type="search" placeholder="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" aria-label="Search administrators" />

      {users.status === "loading" && <LoadingLines count={3} label="Loading accounts" />}
      {users.status === "error" && <ErrorState message={users.error} onRetry={users.retry} />}
      {users.status === "success" && users.data.length === 0 && <EmptyState title="No administrators found" />}
      {users.status === "success" && users.data.length > 0 && (
        <div className="overflow-x-auto rounded-lg border bg-white">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr><th scope="col" className="px-4 py-3">Name</th><th scope="col" className="px-4 py-3">Role</th><th scope="col" className="px-4 py-3">Status</th><th scope="col" className="px-4 py-3">Last sign-in</th><th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody className="divide-y">
              {users.data.map((u) => {
                const isMe = u.id === me?.id;
                return (
                  <tr key={u.id}>
                    <td className="px-4 py-3"><span className="font-medium">{u.display_name}</span>{isMe && <Badge variant="secondary" className="ml-2">You</Badge>}<span className="block text-xs text-muted-foreground">{u.email}</span></td>
                    <td className="px-4 py-3">
                      <SelectInput id={`role-${u.id}`} value={u.role} disabled={isMe} onChange={(v) => changeRole(u, v)} options={ROLE_OPTIONS} />
                    </td>
                    <td className="px-4 py-3"><Badge variant={u.is_active ? "success" : "outline"}>{u.is_active ? "Active" : "Disabled"}</Badge></td>
                    <td className="px-4 py-3 text-muted-foreground">{u.last_login_at ? formatDateTime(u.last_login_at) : "Never"}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" disabled={isMe} onClick={() => toggleActive(u)}>{u.is_active ? "Disable" : "Enable"}<span className="sr-only"> {u.display_name}</span></Button>
                        <Button size="sm" variant="ghost" disabled={isMe} onClick={() => { setPasswordFor(u); setTempPassword(""); setFormError(null); }}><KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> Set password<span className="sr-only"> {u.display_name}</span></Button>
                        <Button size="sm" variant="ghost" onClick={() => setRevokeFor(u)}><LogOut className="h-3.5 w-3.5" aria-hidden="true" /> Sign out everywhere<span className="sr-only"> {u.display_name}</span></Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={creating} title="New administrator" onClose={() => setCreating(false)}>
        <form onSubmit={create} className="space-y-4" noValidate>
          <Field id="nu-name" label="Full name"><TextInput id="nu-name" value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} /></Field>
          <Field id="nu-email" label="Email"><TextInput id="nu-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field id="nu-role" label="Role" hint="Admins manage the catalogue, orders, customers and reports. Super admins also manage accounts and the database.">
            <SelectInput id="nu-role" value={form.role} onChange={(v) => setForm({ ...form, role: v as "admin" | "super_admin" })} options={ROLE_OPTIONS} />
          </Field>
          <Field id="nu-pass" label="Temporary password" hint="At least 12 characters. Share it securely; the person should change it at once.">
            <TextInput id="nu-pass" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          {formError && <Alert tone="error">{formError}</Alert>}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setCreating(false)}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? "Creating…" : "Create account"}</Button></div>
        </form>
      </Modal>

      <Modal open={passwordFor !== null} title={`Set a temporary password for ${passwordFor?.display_name ?? ""}`} onClose={() => setPasswordFor(null)}>
        <form onSubmit={setPassword} className="space-y-4" noValidate>
          <Field id="tp-pass" label="New temporary password" hint="Their existing sessions are signed out."><TextInput id="tp-pass" type="password" autoComplete="new-password" value={tempPassword} onChange={(e) => setTempPassword(e.target.value)} /></Field>
          {formError && <Alert tone="error">{formError}</Alert>}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setPasswordFor(null)}>Cancel</Button><Button type="submit" disabled={saving}>Set password</Button></div>
        </form>
      </Modal>

      <ConfirmDialog open={revokeFor !== null} title="Sign out everywhere?" message={`${revokeFor?.display_name ?? ""} will be signed out of every device. They can sign in again with their password.`} confirmLabel="Sign out everywhere" destructive busy={saving} onConfirm={revoke} onCancel={() => setRevokeFor(null)} />
    </div>
  );
}
