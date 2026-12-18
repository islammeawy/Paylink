import { useState } from "react";
import { AlertCircle, CheckCircle2, CreditCard, Loader2, ShieldCheck, X } from "lucide-react";
import { ApiProblemError, paylinkApi } from "../api/client";
import type { AccountDto } from "../types";

interface TopUpModalProps {
  open: boolean;
  walletId: string;
  tier: "BASIC" | "VERIFIED";
  onClose: () => void;
  onSuccess: () => void;
}

const TOPUP_STORAGE_KEY = "paylink_daily_topup_v1";

function getDailyTopUpTotal(walletId: string): number {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const raw = localStorage.getItem(TOPUP_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as Record<string, { date: string; total: number }>;
    const entry = parsed[walletId];
    return entry && entry.date === today ? entry.total : 0;
  } catch {
    return 0;
  }
}

function recordDailyTopUp(walletId: string, amount: number): void {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const raw = localStorage.getItem(TOPUP_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, { date: string; total: number }>) : {};
    const prev = parsed[walletId];
    const current = prev && prev.date === today ? prev.total : 0;
    parsed[walletId] = { date: today, total: current + amount };
    localStorage.setItem(TOPUP_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage errors
  }
}

export function TopUpModal({ open, walletId, tier, onClose, onSuccess }: TopUpModalProps) {
  const [amount, setAmount] = useState("500.00");
  const [source, setSource] = useState<"SIMULATED_CARD" | "AGENT_CASH">("SIMULATED_CARD");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const dailyLimit = tier === "VERIFIED" ? 30_000 : 5_000;
  const usedToday = getDailyTopUpTotal(walletId);
  const remainingToday = Math.max(0, dailyLimit - usedToday);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      setError("Please enter a valid top-up amount.");
      return;
    }
    if (num > remainingToday) {
      setError(
        `Daily top-up limit exceeded. Your ${tier} tier allows ${dailyLimit.toLocaleString()} EGP/day (${remainingToday.toFixed(2)} EGP remaining today).`,
      );
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await paylinkApi.topUpWallet({
        walletId,
        amount: num.toFixed(2),
        reference: `TOPUP-${Date.now()}`,
        source,
      });
      recordDailyTopUp(walletId, num);
      onSuccess();
      onClose();
    } catch (err) {
      if (err instanceof ApiProblemError) {
        setError(err.problem.detail || "Top-up failed.");
      } else {
        setError("Top-up failed.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Add Money to Wallet</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
          Daily top-up limit ({tier}): <strong>{dailyLimit.toLocaleString()} EGP</strong> ·{" "}
          Remaining today: <strong>{remainingToday.toFixed(2)} EGP</strong>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <div className="grid grid-cols-4 gap-2">
            {["100.00", "250.00", "500.00", "1000.00"].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setAmount(preset)}
                className={`rounded-xl border py-2 text-xs font-semibold transition ${
                  amount === preset
                    ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                    : "border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                +{Number(preset)}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700">
              Amount (EGP)
            </label>
            <input
              type="number"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700">
              Funding Source
            </label>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSource("SIMULATED_CARD")}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                  source === "SIMULATED_CARD"
                    ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                    : "border-slate-200 text-slate-600"
                }`}
              >
                Debit / Credit Card
              </button>
              <button
                type="button"
                onClick={() => setSource("AGENT_CASH")}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                  source === "AGENT_CASH"
                    ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                    : "border-slate-200 text-slate-600"
                }`}
              >
                Agent Cash Deposit
              </button>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Add {amount || "0.00"} EGP
          </button>
        </form>
      </div>
    </div>
  );
}

interface VerifyKycModalProps {
  open: boolean;
  account: AccountDto;
  onClose: () => void;
  onVerified: (updated: AccountDto) => void;
}

export function VerifyKycModal({
  open,
  account,
  onClose,
  onVerified,
}: VerifyKycModalProps) {
  const [nationalId, setNationalId] = useState("29801011234567");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^[0-9]{14}$/.test(nationalId.trim())) {
      setError("Please enter a valid 14-digit Egyptian National ID.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const updated = await paylinkApi.verifyAccount(account.id, nationalId.trim());
      onVerified(updated);
      onClose();
    } catch (err) {
      if (err instanceof ApiProblemError) {
        setError(err.problem.detail || "Verification failed.");
      } else {
        setError("Verification failed.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl ring-1 ring-slate-200">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">Verify Your Account</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-xs text-slate-500">
          Upgrading to a Verified account increases your daily payment limit from{" "}
          <strong>5,000 EGP</strong> to <strong>30,000 EGP</strong>.
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700">
              14-Digit National ID
            </label>
            <input
              type="text"
              value={nationalId}
              onChange={(e) => setNationalId(e.target.value)}
              placeholder="29801011234567"
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            Verify & Upgrade Limit
          </button>
        </form>
      </div>
    </div>
  );
}
