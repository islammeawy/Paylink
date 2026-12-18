import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  CreditCard,
  LogOut,
  Moon,
  Receipt,
  Settings,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
import { paylinkApi } from "./api/client";
import { AdminView } from "./components/AdminView";
import { AuthScreen } from "./components/AuthScreen";
import { NotificationsView } from "./components/NotificationsView";
import { PayBillFlow } from "./components/PayBillFlow";
import { ReceiptModal } from "./components/ReceiptModal";
import { RecentActivityView } from "./components/RecentActivityView";
import { SettingsModal } from "./components/SettingsModal";
import { TopUpModal, VerifyKycModal } from "./components/WalletModals";
import type {
  AccountDto,
  HealthCheckStatus,
  ReceiptRecord,
  WalletBalanceDto,
} from "./types";
import { clearReceipts, loadReceipts, saveReceipt } from "./utils/billers";

type ConsumerTab = "pay" | "activity" | "alerts" | "admin";

const AUTH_STORAGE_KEY = "paylink_auth_account_v1";
const THEME_STORAGE_KEY = "paylink_theme_v1";

function loadSavedTheme(): "light" | "dark" {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function loadSavedAccount(): AccountDto | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AccountDto) : null;
  } catch {
    return null;
  }
}

export function App() {
  const [account, setAccount] = useState<AccountDto | null>(() => loadSavedAccount());
  const [wallet, setWallet] = useState<WalletBalanceDto | null>(null);
  const [tab, setTab] = useState<ConsumerTab>("pay");
  const [theme, setTheme] = useState<"light" | "dark">(() => loadSavedTheme());
  const [mockMode, setMockMode] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);

  const [health, setHealth] = useState<HealthCheckStatus>({
    up: false,
    checkedAt: new Date().toISOString(),
  });
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>(() =>
    account ? loadReceipts(account.id) : [],
  );
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptRecord | null>(null);

  const refreshHealth = useCallback(async () => {
    setCheckingHealth(true);
    const status = await paylinkApi.checkHealth();
    setHealth(status);
    setCheckingHealth(false);
  }, []);

  const refreshWalletAndAccount = useCallback(async (acc: AccountDto | null) => {
    if (!acc || acc.role === "ADMIN") {
      setWallet(null);
      return;
    }
    try {
      const fresh = await paylinkApi.getAccount(acc.id);
      setAccount(fresh);
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(fresh));
      if (fresh.walletId) {
        const bal = await paylinkApi.getWalletBalance(fresh.walletId);
        setWallet(bal);
      }
    } catch {
      // If account no longer exists in DB, keep session or let user re-auth
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  useEffect(() => {
    if (account) {
      void refreshWalletAndAccount(account);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.id]);

  function handleAuthenticated(loggedIn: AccountDto) {
    setAccount(loggedIn);
    setTab(loggedIn.role === "ADMIN" ? "admin" : "pay");
    setReceipts(loadReceipts(loggedIn.id));
    try {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(loggedIn));
    } catch {
      // Ignore storage errors
    }
    void refreshWalletAndAccount(loggedIn);
  }

  function handleSignOut() {
    setAccount(null);
    setWallet(null);
    setReceipts([]);
    setSelectedReceipt(null);
    setTab("pay");
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  function handleReceiptCreated(receipt: ReceiptRecord) {
    if (!account) return;
    setReceipts(saveReceipt(account.id, receipt));
  }

  function handleUpdateReceipt(updated: ReceiptRecord) {
    if (!account) return;
    setSelectedReceipt(updated);
    setReceipts((prev) => {
      const next = prev.map((r) => (r.id === updated.id ? updated : r));
      try {
        localStorage.setItem(`paylink_recent_activity_v1_${account.id}`, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  function handleClearHistory() {
    if (!account) return;
    setReceipts(clearReceipts(account.id));
  }

  if (!account) {
    return <AuthScreen health={health} onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div
      className={`min-h-screen transition-colors ${
        theme === "dark"
          ? "bg-slate-950 text-slate-100"
          : "bg-slate-50 text-slate-900"
      }`}
    >
      <header
        className={`sticky top-0 z-20 border-b backdrop-blur-md ${
          theme === "dark"
            ? "border-slate-800 bg-slate-900/90"
            : "border-slate-200/80 bg-white/90"
        }`}
      >
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-base font-extrabold text-white shadow-xs">
              P
            </div>
            <div className="hidden sm:block">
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
              <p className="text-xs text-slate-500">
                {account.fullName} · {account.tier}
              </p>
            </div>
          </div>

          <nav className="flex items-center rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
            {(account.role === "ADMIN"
              ? [{ id: "admin", label: "Admin Console", icon: SlidersHorizontal }]
              : [
                  { id: "pay", label: "Pay Bills", icon: CreditCard },
                  { id: "activity", label: "Activity", icon: Receipt },
                  { id: "alerts", label: "Alerts", icon: Bell },
                ]
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id as ConsumerTab)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  tab === id
                    ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden md:inline">{label}</span>
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              aria-label="Toggle dark mode"
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Preferences"
              title="Preferences"
              className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <Settings className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="rounded-xl p-2 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
            >
              <LogOut className="h-4 w-4" />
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

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {tab === "pay" && (
          <PayBillFlow
            mockMode={mockMode}
            account={account}
            wallet={wallet}
            onOpenTopUp={() => setTopUpOpen(true)}
            onOpenVerify={() => setVerifyOpen(true)}
            onPaymentSuccess={() => void refreshWalletAndAccount(account)}
            onReceiptCreated={handleReceiptCreated}
            onViewActivity={() => setTab("activity")}
          />
        )}
        {tab === "activity" && (
          <RecentActivityView
            walletId={account.walletId}
            receipts={receipts}
            onSelectReceipt={setSelectedReceipt}
            onSaveReceipt={handleReceiptCreated}
            onClearHistory={handleClearHistory}
            onGoPay={() => setTab("pay")}
          />
        )}
        {tab === "alerts" && <NotificationsView customerId={account.id} />}
        {tab === "admin" && <AdminView actorId={account.id} />}
      </main>

      <ReceiptModal
        receipt={selectedReceipt}
        customerId={account.id}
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

      {account.walletId && (
        <TopUpModal
          open={topUpOpen}
          walletId={account.walletId}
          tier={account.tier}
          onClose={() => setTopUpOpen(false)}
          onSuccess={() => void refreshWalletAndAccount(account)}
        />
      )}

      <VerifyKycModal
        open={verifyOpen}
        account={account}
        onClose={() => setVerifyOpen(false)}
        onVerified={(updated) => {
          setAccount(updated);
          localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(updated));
        }}
      />
    </div>
  );
}
