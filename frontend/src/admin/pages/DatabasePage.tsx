import { useState } from "react";
import { adminApi } from "../adminApi";
import { useAdminData, useAdminSession } from "../session";
import { useToast } from "../ui/Toast";
import { ConfirmDialog } from "../ui/Modal";
import { RequireRole } from "../components/RequireRole";
import { StatCard } from "../components/StatCard";
import { errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { ErrorState, LoadingLines } from "@/components/state/States";

export default function DatabasePage() {
  return (
    <RequireRole role="super_admin">
      <DatabaseContent />
    </RequireRole>
  );
}

function DatabaseContent() {
  const { csrf } = useAdminSession();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const status = useAdminData((token, signal) => adminApi.databaseStatus(token, signal), []);

  async function purge() {
    if (!csrf) return;
    setBusy(true);
    try {
      const result = await adminApi.purgeExpiredSessions(csrf);
      toast.success(`${result.removed} expired session record(s) removed.`);
      status.retry();
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Database</h1>
        <p className="text-sm text-muted-foreground">Read-only status and safe maintenance. There is no SQL console in the dashboard.</p>
      </div>

      {status.status === "loading" && <LoadingLines count={3} label="Checking the database" />}
      {status.status === "error" && <ErrorState message={status.error} onRetry={status.retry} />}
      {status.status === "success" && (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <StatCard label="Database" value={status.data.database} />
            <StatCard label="PostgreSQL" value={status.data.server_version.split(" ")[0]} hint={`Checked ${formatDateTime(status.data.checked_at)}`} />
            <StatCard label="Schema version" value={status.data.migration_revision ?? "Unknown"} hint="The latest migration applied to this database" />
          </div>
          <section aria-labelledby="table-counts" className="space-y-2">
            <h2 id="table-counts" className="text-lg font-semibold">Records by table</h2>
            <div className="overflow-x-auto rounded-lg border bg-white">
              <table className="w-full text-sm">
                <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr><th scope="col" className="px-4 py-3">Table</th><th scope="col" className="px-4 py-3 text-right">Rows</th></tr>
                </thead>
                <tbody className="divide-y">
                  {status.data.tables.map((t) => (
                    <tr key={t.name}><td className="px-4 py-2 font-mono text-xs">{t.name}</td><td className="px-4 py-2 text-right tabular-nums">{t.rows.toLocaleString("en-IN")}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <section aria-labelledby="maintenance" className="space-y-3 rounded-lg border bg-white p-4 md:p-6">
        <h2 id="maintenance" className="text-lg font-semibold">Maintenance</h2>
        <p className="text-sm text-muted-foreground">Removes browser-session records that ended more than 30 days ago. Current sessions and order history are not touched.</p>
        <Alert tone="info">Backups and restores are done from the server. See the backup guide in the project documentation.</Alert>
        <Button variant="outline" onClick={() => setConfirming(true)}>Remove long-expired session records</Button>
      </section>

      <ConfirmDialog open={confirming} title="Remove expired session records?" message="Only records that ended more than 30 days ago are removed. This cannot be undone." confirmLabel="Remove records" destructive busy={busy} onConfirm={purge} onCancel={() => setConfirming(false)} />
    </div>
  );
}
