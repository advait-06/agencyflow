import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { ApiError, httpStatusOf } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import { adminApi } from "./adminApi";
import type { AdminUser } from "./types";

type Status = "checking" | "signed-in" | "signed-out";

interface AdminSessionValue {
  status: Status;
  user: AdminUser | null;
  /** Per-session CSRF token, kept in memory only. Never a credential. */
  csrf: string | null;
  /** True after the server ended a session that was in use. Shown on the sign-in page. */
  expired: boolean;
  signIn: (user: AdminUser, csrf: string) => void;
  signOut: () => void;
  endExpired: () => void;
}

const AdminSessionContext = createContext<AdminSessionValue | null>(null);

export function AdminSessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("checking");
  const [user, setUser] = useState<AdminUser | null>(null);
  const [csrf, setCsrf] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);

  // Ask the server whether the HTTP-only cookie is still a valid session.
  useEffect(() => {
    const controller = new AbortController();
    adminApi
      .session(controller.signal)
      .then((result) => {
        setUser(result.user);
        setCsrf(result.csrf_token);
        setStatus("signed-in");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setUser(null);
        setCsrf(null);
        setStatus("signed-out");
        void error;
      });
    return () => controller.abort();
  }, []);

  const value = useMemo<AdminSessionValue>(
    () => ({
      status,
      user,
      csrf,
      expired,
      signIn: (nextUser, nextCsrf) => {
        setUser(nextUser);
        setCsrf(nextCsrf);
        setExpired(false);
        setStatus("signed-in");
      },
      signOut: () => {
        const current = csrf;
        setUser(null);
        setCsrf(null);
        setStatus("signed-out");
        if (current) void adminApi.logout(current).catch(() => undefined);
      },
      endExpired: () => {
        setUser(null);
        setCsrf(null);
        setExpired(true);
        setStatus("signed-out");
      },
    }),
    [status, user, csrf, expired],
  );

  return <AdminSessionContext.Provider value={value}>{children}</AdminSessionContext.Provider>;
}

export function useAdminSession(): AdminSessionValue {
  const context = useContext(AdminSessionContext);
  if (!context) throw new Error("useAdminSession must be used inside AdminSessionProvider");
  return context;
}

/** Waits for the session check, then sends visitors without a session to the sign-in page. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { status } = useAdminSession();
  const location = useLocation();
  if (status === "checking") {
    return <div role="status" className="p-8 text-center text-sm text-muted-foreground">Checking your session…</div>;
  }
  if (status === "signed-out") {
    return <Navigate to="/admin/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return <>{children}</>;
}

/**
 * Loads admin data. If the server says the session has ended (HTTP 401), the visitor is
 * signed out and sent to sign in again, with a message.
 */
export function useAdminData<T>(loader: (csrf: string | null, signal: AbortSignal) => Promise<T>, deps: unknown[]) {
  const { csrf, endExpired } = useAdminSession();
  const navigate = useNavigate();
  const state = useAsync<T>((signal) => loader(csrf, signal), [csrf, ...deps]);

  useEffect(() => {
    if (state.status === "error" && state.httpStatus === 401) {
      endExpired();
      navigate("/admin/login", { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status, state.httpStatus]);

  return state;
}

export { ApiError, httpStatusOf };
