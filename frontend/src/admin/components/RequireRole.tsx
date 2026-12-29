import type { ReactNode } from "react";
import { EmptyState } from "@/components/state/States";
import { useAdminSession } from "../session";

/** Hides a page from roles that may not use it. The server enforces the same rule on every request. */
export function RequireRole({ role, children }: { role: "super_admin"; children: ReactNode }) {
  const { user } = useAdminSession();
  if (user?.role !== role) {
    return <EmptyState title="Not available for your role" description="Only a super admin can open this page. Ask a super admin if you need access." />;
  }
  return <>{children}</>;
}
