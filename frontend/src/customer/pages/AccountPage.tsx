import { useEffect, useState, type FormEvent } from "react";
import { customerApi } from "../customerApi";
import { useCustomerSession } from "../session";
import { AccountNav } from "../components/AccountNav";
import { errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function AccountPage() {
  const { profile, csrf, setProfile } = useCustomerSession();
  const [form, setForm] = useState({ shop_name: "", owner_name: "", email: "" });
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) setForm({ shop_name: profile.shop_name, owner_name: profile.owner_name, email: profile.email ?? "" });
  }, [profile]);

  if (!profile) return null;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!csrf) return;
    setSaving(true);
    setMessage(null);
    try {
      const next = await customerApi.updateProfile(csrf, {
        shop_name: form.shop_name.trim(),
        owner_name: form.owner_name.trim(),
        email: form.email.trim(),
      });
      setProfile({ ...profile, ...next });
      setMessage({ tone: "success", text: "Your details have been saved." });
    } catch (cause) {
      setMessage({ tone: "error", text: errorMessage(cause) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 py-6">
      <h1 className="text-2xl font-bold">Your account</h1>
      <AccountNav />
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_280px]">
        <form onSubmit={save} className="space-y-4 rounded-lg border bg-card p-4 md:p-6" aria-labelledby="profile-heading" noValidate>
          <h2 id="profile-heading" className="font-semibold">Business details</h2>
          <div className="space-y-1">
            <label htmlFor="profile-shop" className="text-sm font-medium">Shop or business name</label>
            <Input id="profile-shop" value={form.shop_name} onChange={(e) => setForm({ ...form, shop_name: e.target.value })} />
          </div>
          <div className="space-y-1">
            <label htmlFor="profile-owner" className="text-sm font-medium">Owner or contact person</label>
            <Input id="profile-owner" value={form.owner_name} onChange={(e) => setForm({ ...form, owner_name: e.target.value })} />
          </div>
          <div className="space-y-1">
            <label htmlFor="profile-email" className="text-sm font-medium">Email <span className="font-normal text-muted-foreground">(optional)</span></label>
            <Input id="profile-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          {message && <Alert tone={message.tone === "success" ? "success" : "error"}>{message.text}</Alert>}
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button>
        </form>
        <aside className="space-y-3 rounded-lg border bg-card p-4 text-sm" aria-label="Sign-in details">
          <p className="font-semibold">Sign-in details</p>
          <p>Mobile number: <span className="font-medium">{profile.mobile}</span></p>
          <p className="text-muted-foreground">The mobile number is your sign-in and cannot be changed here. Contact the store if it has changed.</p>
          {profile.last_login_at && <p className="text-muted-foreground">Last signed in {formatDateTime(profile.last_login_at)}</p>}
        </aside>
      </div>
    </div>
  );
}
