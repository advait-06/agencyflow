import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { customerApi } from "../customerApi";
import { useCustomerSession } from "../session";
import { errorMessage } from "@/lib/api";
import { normalizeMobile } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const MIN_PASSWORD = 12;

export default function RegisterPage() {
  const { signIn, status } = useCustomerSession();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/account";
  const [form, setForm] = useState({ shop_name: "", owner_name: "", mobile: "", email: "", password: "", confirm_password: "" });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === "signed-in") {
    navigate("/account", { replace: true });
    return null;
  }

  const update = (name: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [name]: event.target.value }));

  function validate(): string | null {
    if (form.shop_name.trim().length < 2) return "Enter your shop name.";
    if (form.owner_name.trim().length < 2) return "Enter the owner's or contact person's name.";
    if (!normalizeMobile(form.mobile)) return "Enter a valid 10-digit mobile number, for example 98765 43210.";
    if (form.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) return "Enter a valid email address, or leave it blank.";
    if (form.password.length < MIN_PASSWORD) return `Use a password of at least ${MIN_PASSWORD} characters.`;
    if (form.password !== form.confirm_password) return "The two passwords do not match.";
    return null;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const session = await customerApi.register({
        shop_name: form.shop_name.trim(),
        owner_name: form.owner_name.trim(),
        mobile: normalizeMobile(form.mobile) ?? form.mobile,
        email: form.email.trim() || null,
        password: form.password,
        confirm_password: form.confirm_password,
      });
      signIn(session);
      navigate(from, { replace: true });
    } catch (cause) {
      setError(errorMessage(cause));
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-6 py-8">
      <div>
        <h1 className="text-2xl font-bold">Create your trade account</h1>
        <p className="text-sm text-muted-foreground">
          Register once to order faster and see your order history. Your mobile number is your sign-in.
        </p>
      </div>
      <form onSubmit={submit} noValidate className="space-y-4 rounded-lg border bg-card p-4 md:p-6">
        <div className="space-y-1">
          <label htmlFor="reg-shop" className="text-sm font-medium">Shop or business name</label>
          <Input id="reg-shop" autoComplete="organization" value={form.shop_name} onChange={update("shop_name")} />
        </div>
        <div className="space-y-1">
          <label htmlFor="reg-owner" className="text-sm font-medium">Owner or contact person</label>
          <Input id="reg-owner" autoComplete="name" value={form.owner_name} onChange={update("owner_name")} />
        </div>
        <div className="space-y-1">
          <label htmlFor="reg-mobile" className="text-sm font-medium">Mobile number</label>
          <Input id="reg-mobile" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" value={form.mobile} onChange={update("mobile")} />
        </div>
        <div className="space-y-1">
          <label htmlFor="reg-email" className="text-sm font-medium">Email <span className="font-normal text-muted-foreground">(optional)</span></label>
          <Input id="reg-email" type="email" autoComplete="email" value={form.email} onChange={update("email")} />
        </div>
        <div className="space-y-1">
          <label htmlFor="reg-password" className="text-sm font-medium">Password</label>
          <Input id="reg-password" type="password" autoComplete="new-password" value={form.password} onChange={update("password")} />
          <p className="text-xs text-muted-foreground">At least {MIN_PASSWORD} characters.</p>
        </div>
        <div className="space-y-1">
          <label htmlFor="reg-confirm" className="text-sm font-medium">Confirm password</label>
          <Input id="reg-confirm" type="password" autoComplete="new-password" value={form.confirm_password} onChange={update("confirm_password")} />
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" variant="cta" className="w-full" disabled={submitting}>
          {submitting ? "Creating your account…" : "Create account"}
        </Button>
      </form>
      <p className="text-sm">
        Already registered?{" "}
        <Link to="/account/login" state={{ from }} className="font-medium text-primary hover:underline">Sign in</Link>
      </p>
    </div>
  );
}
