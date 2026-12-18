import { ExternalLink, RefreshCw, X } from "lucide-react";
import type { HealthCheckStatus } from "../types";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  mockMode: boolean;
  onToggleMockMode: (next: boolean) => void;
  health: HealthCheckStatus;
  checkingHealth: boolean;
  onRefreshHealth: () => void;
}

export function SettingsModal({
  open,
  onClose,
  mockMode,
  onToggleMockMode,
  health,
  checkingHealth,
  onRefreshHealth,
}: SettingsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl ring-1 ring-slate-200">
        <div className="flex items-center justify-between">
          <h2 id="settings-modal-title" className="text-base font-bold text-slate-900">
            Preferences
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close preferences"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="pr-4">
              <div className="text-sm font-semibold text-slate-900">Demo Mode</div>
              <div className="mt-0.5 text-xs text-slate-500">
                Explore billers and test receipts locally without connecting to the live server.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={mockMode}
              onClick={() => onToggleMockMode(!mockMode)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                mockMode ? "bg-emerald-600" : "bg-slate-300"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition ${
                  mockMode ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-slate-200 p-4">
            <div>
              <div className="text-sm font-semibold text-slate-900">Service Connection</div>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    health.up ? "bg-emerald-500" : "bg-rose-500"
                  }`}
                />
                {health.up ? "Online and ready" : "Offline"}
              </div>
            </div>
            <button
              type="button"
              onClick={onRefreshHealth}
              disabled={checkingHealth}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingHealth ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          <a
            href="/api/docs"
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between rounded-2xl border border-slate-200 p-4 text-sm font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
          >
            <div>
              <div className="font-semibold text-slate-900">API Docs</div>
              <div className="text-xs text-slate-500">Open Swagger reference in a new tab</div>
            </div>
            <ExternalLink className="h-4 w-4 text-slate-400" />
          </a>
        </div>
      </div>
    </div>
  );
}
