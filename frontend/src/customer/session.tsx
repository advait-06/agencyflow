import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { customerApi } from "./customerApi";
import type { CustomerProfile, CustomerSession } from "./types";

type Status = "checking" | "signed-in" | "signed-out";

export interface CustomerSessionValue {
  status: Status;
  profile: CustomerProfile | null;
  csrf: string | null;
  signIn: (session: CustomerSession) => void;
  signOut: () => void;
  setProfile: (profile: CustomerProfile) => void;
}

const ANONYMOUS: CustomerSessionValue = {
  status: "signed-out",
  profile: null,
  csrf: null,
  signIn: () => undefined,
  signOut: () => undefined,
  setProfile: () => undefined,
};

const CustomerSessionContext = createContext<CustomerSessionValue | null>(null);

export function CustomerSessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("checking");
  const [profile, setProfileState] = useState<CustomerProfile | null>(null);
  const [csrf, setCsrf] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    customerApi
      .session(controller.signal)
      .then((session) => {
        setProfileState(session.profile);
        setCsrf(session.csrf_token);
        setStatus("signed-in");
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setProfileState(null);
        setCsrf(null);
        setStatus("signed-out");
      });
    return () => controller.abort();
  }, []);

  const value = useMemo<CustomerSessionValue>(
    () => ({
      status,
      profile,
      csrf,
      signIn: (session) => {
        setProfileState(session.profile);
        setCsrf(session.csrf_token);
        setStatus("signed-in");
      },
      signOut: () => {
        const current = csrf;
        setProfileState(null);
        setCsrf(null);
        setStatus("signed-out");
        if (current) void customerApi.logout(current).catch(() => undefined);
      },
      setProfile: (next) => setProfileState(next),
    }),
    [status, profile, csrf],
  );

  return <CustomerSessionContext.Provider value={value}>{children}</CustomerSessionContext.Provider>;
}

/** Without a provider (for example in an isolated component test) the visitor is treated as signed out. */
export function useCustomerSession(): CustomerSessionValue {
  return useContext(CustomerSessionContext) ?? ANONYMOUS;
}

/** Protects account pages. Signed-out visitors are sent to sign in, and then returned here. */
export function RequireCustomer({ children }: { children: ReactNode }) {
  const { status } = useCustomerSession();
  const location = useLocation();
  if (status === "checking") {
    return <div role="status" className="py-12 text-center text-sm text-muted-foreground">Loading your account…</div>;
  }
  if (status === "signed-out") {
    return <Navigate to="/account/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return <>{children}</>;
}
