import { useState, type FormEvent } from "react";
import {useSellers} from "@/lib/store"
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Lock } from "lucide-react";
import { adminApi } from "../adminApi";
import { useAdminSession } from "../session";
import { errorMessage } from "@/lib/api";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function LoginPage() {
  const { status, expired, signIn } = useAdminSession();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/admin";
  const sellers=useSellers()
  const [seller,choose]=useState("")
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === "signed-in") return <Navigate to={from} replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError("Enter your email address and password.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await adminApi.login(email.trim(), password,undefined,seller||undefined);
      setPassword("");
      signIn(result.user, result.csrf_token);
      navigate(from, { replace: true });
    } catch (cause) {
      setError(errorMessage(cause));
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-secondary/40 p-4">
      <div className="w-full max-w-sm space-y-6 rounded-xl border bg-white p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <Lock className="h-6 w-6" aria-hidden="true" />
          <div>
            <h1 className="text-xl font-bold">{sellers?"Wholesaler sign in":"Administrator sign in"}</h1>
            <p className="text-sm text-muted-foreground">For store staff only.</p>
          </div>
        </div>
        {expired && (
          <Alert tone="info">
            <span>Your session has ended. Please sign in again.</span>
          </Alert>
        )}
        {sellers&&<a className="block text-sm font-semibold text-primary" href="/sell">Register your business or check application status →</a>}
        <form onSubmit={submit} className="space-y-3" noValidate>
          {sellers&&<label className="block text-sm font-medium">Business<select required className="mt-1 block w-full rounded-md border bg-white p-2" value={seller} onChange={e=>choose(e.target.value)}><option value="">Choose your business</option>{sellers.map(s=><option value={s.slug} key={s.slug}>{s.name}</option>)}</select></label>}
          <label htmlFor="admin-email" className="text-sm font-medium">Email</label>
          <Input id="admin-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          <label htmlFor="admin-password" className="text-sm font-medium">Password</label>
          <Input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <Alert tone="error">{error}</Alert>}
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      </div>
    </div>
  );
}
