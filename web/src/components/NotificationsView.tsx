import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCircle2, Clock, RefreshCw, XCircle } from "lucide-react";
import { ApiProblemError, paylinkApi } from "../api/client";
import type { NotificationLogRecord } from "../types";

interface NotificationsViewProps {
  customerId: string;
}

export function NotificationsView({ customerId }: NotificationsViewProps) {
  const [items, setItems] = useState<NotificationLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await paylinkApi.listNotifications({ recipient: customerId });
      setItems(list);
    } catch (err) {
      if (err instanceof ApiProblemError) {
        setError(err.problem.detail || "Unable to load notifications.");
      } else {
        setError("Unable to load notifications.");
      }
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Alerts</h1>
          <p className="text-xs text-slate-500">
            Live SMS and Push notifications dispatched for your payments
          </p>
        </div>

        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
          {error}
        </div>
      )}

      {!loading && items.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <Bell className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-base font-semibold text-slate-900">No alerts yet</h2>
          <p className="mt-1 text-sm text-slate-500">
            Payment confirmations and failure notices will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <div
              key={n.notificationId}
              className="flex items-start gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
            >
              <div
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  n.status === "SENT"
                    ? "bg-emerald-50 text-emerald-600"
                    : n.status === "PENDING"
                      ? "bg-amber-50 text-amber-600"
                      : "bg-rose-50 text-rose-600"
                }`}
              >
                {n.status === "SENT" ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : n.status === "PENDING" ? (
                  <Clock className="h-4 w-4" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {n.template.replace(/_/g, " ")}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
                    {n.channel} · {n.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Payment <span className="font-mono">{n.paymentId.slice(0, 8)}…</span> ·{" "}
                  {Object.entries(n.variables)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(" · ")}
                </p>
                {n.lastError && (
                  <p className="mt-1 text-xs text-rose-600">{n.lastError}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
