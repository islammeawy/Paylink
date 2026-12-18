import { useCallback, useEffect, useState } from "react";
import { CreditCard, Receipt, Settings } from "lucide-react";
import { paylinkApi } from "./api/client";
import { PayBillFlow } from "./components/PayBillFlow";
import { ReceiptModal } from "./components/ReceiptModal";
import { RecentActivityView } from "./components/RecentActivityView";
import { SettingsModal } from "./components/SettingsModal";
import type { HealthCheckStatus, ReceiptRecord } from "./types";
import { clearReceipts, loadReceipts, saveReceipt } from "./utils/billers";

type ConsumerTab = "pay" | "activity";

export function App() {
  const [tab, setTab] = useState<ConsumerTab>("pay");
  const [mockMode, setMockMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [health, setHealth] = useState<HealthCheckStatus>({
    up: false,
    checkedAt: new Date().toISOString(),
  });
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>(() => loadReceipts());
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptRecord | null>(null);

  const refreshHealth = useCallback(async () => {
    setCheckingHealth(true);
    const status = await paylinkApi.checkHealth();
    setHealth(status);
    setCheckingHealth(false);
  }, []);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  function handleReceiptCreated(receipt: ReceiptRecord) {
    setReceipts(saveReceipt(receipt));
  }

  function handleUpdateReceipt(updated: ReceiptRecord) {
    setSelectedReceipt(updated);
    setReceipts((prev) => {
      const next = prev.map((r) => (r.id === updated.id ? updated : r));
      try {
        localStorage.setItem("paylink_recent_activity_v1", JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  function handleClearHistory() {
    setReceipts(clearReceipts());
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-base font-extrabold text-white shadow-xs">
              P
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-slate-900">
                  PayLink
                </span>
                <span
                  title={health.up ? "Online" : "Offline"}
                  className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      health.up ? "bg-emerald-500" : "bg-rose-500"
                    }`}
                  />
                  {health.up ? "Online" : "Offline"}
                </span>
              </div>
              <p className="text-xs text-slate-500">Pay your bills in seconds</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <nav className="flex items-center rounded-2xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setTab("pay")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  tab === "pay"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <CreditCard className="h-3.5 w-3.5" />
                <span>Pay a Bill</span>
              </button>
              <button
                type="button"
                onClick={() => setTab("activity")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  tab === "activity"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <Receipt className="h-3.5 w-3.5" />
                <span>Activity</span>
                {receipts.length > 0 && (
                  <span className="rounded-full bg-emerald-100 px-1.5 py-0.2 text-[10px] font-bold text-emerald-700">
                    {receipts.length}
                  </span>
                )}
              </button>
            </nav>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Preferences"
              title="Preferences"
              className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {mockMode && (
        <div className="border-b border-indigo-100 bg-indigo-50/80 px-4 py-2 text-center text-xs font-medium text-indigo-700">
          Demo Mode is active — using sample billers and simulated receipts.{" "}
          <button
            type="button"
            onClick={() => setMockMode(false)}
            className="underline hover:text-indigo-900"
          >
            Switch to live
          </button>
        </div>
      )}

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
        {tab === "pay" ? (
          <PayBillFlow
            mockMode={mockMode}
            onReceiptCreated={handleReceiptCreated}
            onViewActivity={() => setTab("activity")}
          />
        ) : (
          <RecentActivityView
            receipts={receipts}
            onSelectReceipt={setSelectedReceipt}
            onSaveReceipt={handleReceiptCreated}
            onClearHistory={handleClearHistory}
            onGoPay={() => setTab("pay")}
          />
        )}
      </main>

      <ReceiptModal
        receipt={selectedReceipt}
        onClose={() => setSelectedReceipt(null)}
        onUpdateReceipt={handleUpdateReceipt}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        mockMode={mockMode}
        onToggleMockMode={setMockMode}
        health={health}
        checkingHealth={checkingHealth}
        onRefreshHealth={() => void refreshHealth()}
      />
    </div>
  );
}
