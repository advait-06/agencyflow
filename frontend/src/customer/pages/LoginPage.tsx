import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { customerApi } from "../customerApi";
import { useCustomerSession } from "../session";
import { errorMessage } from "@/lib/api";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function LoginPage() {
  const { signIn, status } = useCustomerSession();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/account/orders";
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === "signed-in") return <Navigate to={from} replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mobile.trim() || !password) {
      setError("Enter your mobile number and password.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const session = await customerApi.login(mobile.trim(), password);
      setPassword("");
      signIn(session);
      navigate(from, { replace: true });
    } catch (cause) {
      setError(errorMessage(cause));
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-6 py-8">
      <div>
        <h1 className="text-2xl font-bold">Sign in</h1>
        <p className="text-sm text-muted-foreground">Use the mobile number you registered with.</p>
      </div>
      <form onSubmit={submit} noValidate className="space-y-4 rounded-lg border bg-card p-4 md:p-6">
        <div className="space-y-1">
          <label htmlFor="login-mobile" className="text-sm font-medium">Mobile number</label>
          <Input id="login-mobile" type="tel" inputMode="tel" autoComplete="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} />
        </div>
        <div className="space-y-1">
          <label htmlFor="login-password" className="text-sm font-medium">Password</label>
          <Input id="login-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting ? "Signing in…" : "Sign in"}
        </Button>
        <p className="text-xs text-muted-foreground">Forgotten your password? Please contact the store to reset it.</p>
      </form>
      <p className="text-sm">
        New to us?{" "}
        <Link to="/account/register" className="font-medium text-primary hover:underline">Create an account</Link>
      </p>
    </div>
  );
}
