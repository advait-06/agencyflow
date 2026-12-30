import {Business} from "../components/Business"
import {apiRequest} from "@/lib/api"
import type {StoreConfig} from "@/lib/types"
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { adminApi } from "../adminApi";
import { useAdminSession } from "../session";
import { useToast } from "../ui/Toast";
import { ConfirmDialog } from "../ui/Modal";
import { Field, TextInput } from "../ui/Fields";
import { errorMessage } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import { catalog } from "@/lib/catalog";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";

export default function SettingsPage() {
  const { csrf, user, signOut } = useAdminSession();
  const navigate = useNavigate();
  const toast = useToast();
  const config = useAsync((signal) => user?.shop ? apiRequest<StoreConfig>("GET","/api/admin/store-config",{csrf,signal}) : catalog.config(signal), [user?.shop,csrf]);
  const [updating, setUpdating] = useState(false);
  const [form, setForm] = useState({ current_password: "", new_password: "", confirm_password: "" });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!csrf) return;
    if (form.new_password.length < 12) return setError("The new password must be at least 12 characters.");
    if (form.new_password !== form.confirm_password) return setError("The two new passwords do not match.");
    setSaving(true);
    setError(null);
    try {
      const result = await adminApi.changeOwnPassword(csrf, form);
      setForm({ current_password: "", new_password: "", confirm_password: "" });
      toast.success(result.other_sessions_revoked > 0 ? `Password changed. ${result.other_sessions_revoked} other session(s) signed out.` : "Password changed.");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function signOutEverywhere() {
    if (!csrf) return;
    setSigningOut(true);
    try {
      await adminApi.revokeOwnSessions(csrf);
      signOut();
      navigate("/admin/login", { replace: true });
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setSigningOut(false);
      setConfirmingSignOut(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-sm text-muted-foreground">Your account and the store's public configuration.</p>
      </div>

      <section aria-labelledby="my-account" className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-lg border bg-white p-4 md:p-6">
          <h2 id="my-account" className="font-semibold">Your account</h2>
          <p className="text-sm">{user?.display_name} <Badge variant="secondary">{user?.role === "super_admin" ? "Super admin" : "Admin"}</Badge></p>
          <p className="text-sm text-muted-foreground">{user?.email}</p>
          <Button variant="outline" onClick={() => setConfirmingSignOut(true)}>Sign out of every device</Button>
        </div>

        <form onSubmit={changePassword} className="space-y-3 rounded-lg border bg-white p-4 md:p-6" aria-labelledby="change-pw" noValidate>
          <h2 id="change-pw" className="font-semibold">Change your password</h2>
          <Field id="set-current" label="Current password"><TextInput id="set-current" type="password" autoComplete="current-password" value={form.current_password} onChange={(e) => setForm({ ...form, current_password: e.target.value })} /></Field>
          <Field id="set-new" label="New password" hint="At least 12 characters."><TextInput id="set-new" type="password" autoComplete="new-password" value={form.new_password} onChange={(e) => setForm({ ...form, new_password: e.target.value })} /></Field>
          <Field id="set-confirm" label="Confirm new password"><TextInput id="set-confirm" type="password" autoComplete="new-password" value={form.confirm_password} onChange={(e) => setForm({ ...form, confirm_password: e.target.value })} /></Field>
          {error && <Alert tone="error">{error}</Alert>}
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Change password"}</Button>
        </form>
      </section>

      {user?.shop&&csrf&&user.role==="super_admin"&&<><Business csrf={csrf}/><Business csrf={csrf} invoice/></>}{user?.role === "super_admin" && config.status === "success" && (
        <section className="space-y-2 rounded-lg border bg-white p-5">
          <h2 className="font-semibold">Customer pricing</h2>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={!!config.data.show_order_total} disabled={updating}
              onChange={async e => {
                if (!csrf) return;
                setUpdating(true);
                try {
                  await adminApi.setTotalVisibility(csrf, e.target.checked);
                  config.retry();
                  toast.success("Customer pricing updated.");
                } catch (cause) { toast.error(errorMessage(cause)); }
                finally { setUpdating(false); }
              }} />
            Show order totals to customers
          </label>
          <p className="text-sm text-muted-foreground">Applies across this store at checkout and on order details, including older orders and guest lookups. Product prices stay visible.</p>
        </section>
      )}
      <section aria-labelledby="store-config" className="space-y-2 rounded-lg border bg-white p-4 md:p-6">
        <h2 id="store-config" className="font-semibold">Store configuration (read only)</h2>
        {config.status === "success" && (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">Store name</dt><dd className="font-medium">{config.data.store_name}</dd></div>
            <div><dt className="text-muted-foreground">Currency</dt><dd className="font-medium">{config.data.currency}</dd></div>
            <div><dt className="text-muted-foreground">WhatsApp share number</dt><dd className="font-medium">{config.data.whatsapp_number ? "Configured" : "Not set"}</dd></div>
            <div><dt className="text-muted-foreground">Customer password reset</dt><dd className="font-medium">{config.data.password_reset_available ? "Available" : "Not available: no delivery provider is configured"}</dd></div>
          </dl>
        )}
        <p className="text-xs text-muted-foreground"></p>
      </section>

      <ConfirmDialog open={confirmingSignOut} title="Sign out of every device?" message="You will be signed out here too. Sign in again to continue." confirmLabel="Sign out everywhere" destructive busy={signingOut} onConfirm={signOutEverywhere} onCancel={() => setConfirmingSignOut(false)} />
    </div>
  );
}
