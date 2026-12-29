import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { errorMessage, httpStatusOf } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { adminApi } from "../adminApi";
import { useAdminSession } from "../session";
import type { AdminNotification } from "../types";

const POLL_MS = 30000;

/** Shows new-order alerts. Refreshes every 30 seconds while the tab is visible. */
export function NotificationBell() {
  const { csrf, endExpired } = useAdminSession();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AdminNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState<string | null>(null);

  async function refresh(signal?: AbortSignal) {
    try {
      const page = await adminApi.notifications(csrf, signal);
      setItems(page.items);
      setUnread(page.unread_count);
      setError(null);
    } catch (cause) {
      if (signal?.aborted) return;
      if (httpStatusOf(cause) === 401) endExpired();
      else setError(errorMessage(cause));
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [csrf]);

  async function markRead(id: string) {
    if (!csrf) return;
    await adminApi.markRead(csrf, id).catch(() => undefined);
    await refresh();
  }

  async function markAll() {
    if (!csrf) return;
    await adminApi.markAllRead(csrf).catch(() => undefined);
    await refresh();
  }

  return (
    <div className="relative">
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Notifications, ${unread} unread`}
        aria-expanded={open}
        aria-controls="admin-notifications"
        onClick={() => {
          setOpen((value) => !value);
          if (!open) void refresh();
        }}
        className="relative"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-cta px-1 text-xs font-bold text-cta-ink">
            {unread}
          </span>
        )}
      </Button>
      {open && (
        <div id="admin-notifications" className="absolute right-0 z-50 mt-2 w-[min(22rem,90vw)] rounded-lg border bg-white p-3 text-foreground shadow-lg">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Alerts</h2>
            {unread > 0 && (
              <Button variant="link" size="sm" className="h-auto p-0" onClick={markAll}>
                Mark all read
              </Button>
            )}
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          {items.length === 0 && !error && <p className="py-4 text-sm text-muted-foreground">No alerts yet.</p>}
          <ul className="max-h-80 divide-y overflow-y-auto">
            {items.map((item) => (
              <li key={item.id} className={`py-2 ${item.read_at ? "opacity-60" : ""}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    {item.order_id ? (
                      <Link to={`/admin/orders/${item.order_id}`} className="block truncate text-sm font-medium hover:underline" onClick={() => setOpen(false)}>
                        {item.title}
                      </Link>
                    ) : (
                      <p className="truncate text-sm font-medium">{item.title}</p>
                    )}
                    <p className="truncate text-xs text-muted-foreground">{item.body}</p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(item.created_at)}</p>
                  </div>
                  {!item.read_at && (
                    <Button variant="ghost" size="sm" className="h-auto shrink-0 px-2 py-1 text-xs" onClick={() => markRead(item.id)}>
                      Read
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
