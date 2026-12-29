import { useState, type FormEvent } from "react";
import { customerApi } from "../customerApi";
import { useCustomerSession } from "../session";
import { AccountNav } from "../components/AccountNav";
import { errorMessage } from "@/lib/api";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function PasswordPage() {
  const { csrf } = useCustomerSession();
  const [form, setForm] = useState({ current_password: "", new_password: "", confirm_password: "" });
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!csrf) return;
    if (form.new_password.length < 12) {
      setMessage({ tone: "error", text: "The new password must be at least 12 characters." });
      return;
    }
    if (form.new_password !== form.confirm_password) {
      setMessage({ tone: "error", text: "The two new passwords do not match." });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const result = await customerApi.changePassword(csrf, form);
      setForm({ current_password: "", new_password: "", confirm_password: "" });
      const others = result.other_sessions_revoked;
      setMessage({
        tone: "success",
        text: others > 0
          ? `Your password has been changed. ${others} other signed-in ${others === 1 ? "device was" : "devices were"} signed out.`
          : "Your password has been changed.",
      });
    } catch (cause) {
      setMessage({ tone: "error", text: errorMessage(cause) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 py-6">
      <h1 className="text-2xl font-bold">Change password</h1>
      <AccountNav />
      <form onSubmit={submit} noValidate className="max-w-md space-y-4 rounded-lg border bg-card p-4 md:p-6">
        <div className="space-y-1">
          <label htmlFor="pw-current" className="text-sm font-medium">Current password</label>
          <Input id="pw-current" type="password" autoComplete="current-password" value={form.current_password} onChange={(e) => setForm({ ...form, current_password: e.target.value })} />
        </div>
        <div className="space-y-1">
          <label htmlFor="pw-new" className="text-sm font-medium">New password</label>
          <Input id="pw-new" type="password" autoComplete="new-password" value={form.new_password} onChange={(e) => setForm({ ...form, new_password: e.target.value })} />
          <p className="text-xs text-muted-foreground">At least 12 characters.</p>
        </div>
        <div className="space-y-1">
          <label htmlFor="pw-confirm" className="text-sm font-medium">Confirm new password</label>
          <Input id="pw-confirm" type="password" autoComplete="new-password" value={form.confirm_password} onChange={(e) => setForm({ ...form, confirm_password: e.target.value })} />
        </div>
        {message && <Alert tone={message.tone === "success" ? "success" : "error"}>{message.text}</Alert>}
        <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Change password"}</Button>
      </form>
    </div>
  );
}
