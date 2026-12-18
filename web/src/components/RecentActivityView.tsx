import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Loader2,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { ApiProblemError, paylinkApi } from "../api/client";
import type { BillerCategory, LedgerHistoryDto, ReceiptRecord } from "../types";
import { createReceiptReference } from "../utils/billers";
import { BillerIcon } from "./BillerIcon";

interface RecentActivityViewProps {
  walletId: string | null;
  receipts: ReceiptRecord[];
  onSelectReceipt: (receipt: ReceiptRecord) => void;
  onSaveReceipt: (receipt: ReceiptRecord) => void;
  onClearHistory: () => void;
  onGoPay: () => void;
}

function inferCategory(billerCode: string): BillerCategory {
  const upper = billerCode.toUpperCase();
  if (upper.includes("AQUA")) return "WATER";
  if (upper.includes("ELECTRO")) return "ELECTRICITY";
  if (upper.includes("NET")) return "INTERNET";
  return "MOBILE_TOPUP";
}

export function RecentActivityView({
  walletId,
  receipts,
  onSelectReceipt,
  onSaveReceipt,
  onClearHistory,
  onGoPay,
}: RecentActivityViewProps) {
  const [subTab, setSubTab] = useState<"receipts" | "ledger">("receipts");
  const [lookupId, setLookupId] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [ledger, setLedger] = useState<LedgerHistoryDto[]>([]);
  const [loadingLedger, setLoadingLedger] = useState(false);

  const loadLedger = useCallback(async () => {
    if (!walletId) return;
    setLoadingLedger(true);
    try {
      const items = await paylinkApi.getWalletHistory(walletId);
      setLedger(items);
    } catch {
      // Ignore transient errors
    } finally {
      setLoadingLedger(false);
    }
  }, [walletId]);

  useEffect(() => {
    if (subTab === "ledger") {
      void loadLedger();
    }
  }, [subTab, loadLedger]);

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = lookupId.trim();
    if (!trimmed) return;

    setLookingUp(true);
    setLookupError(null);
    try {
      const payment = await paylinkApi.getPayment(trimmed);
      const record: ReceiptRecord = {
        id: payment.id,
        paymentId: payment.id,
        referenceNumber:
          payment.billerReference || createReceiptReference(payment.billerCode),
        billerCode: payment.billerCode,
        billerName: payment.billerCode,
        serviceName: "Bill Payment",
        category: inferCategory(payment.billerCode),
        accountDisplay: payment.billerReference || payment.id.slice(0, 8),
        billAmount: payment.billAmount,
        feeAmount: payment.feeAmount,
        totalAmount: payment.totalAmount,
        createdAt: payment.createdAt || new Date().toISOString(),
        mode: "Paid",
        status: payment.state,
      };
      onSaveReceipt(record);
      onSelectReceipt(record);
      setLookupId("");
    } catch (err) {
      if (err instanceof ApiProblemError) {
        setLookupError(err.problem.detail || "Payment not found.");
      } else {
        setLookupError("Unable to look up that payment right now.");
      }
    } finally {
      setLookingUp(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Wallet & History
          </h1>
          <p className="text-xs text-slate-500">
            View payment receipts or inspect your double-entry wallet ledger
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setSubTab("receipts")}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                subTab === "receipts"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500"
              }`}
            >
              Receipts
            </button>
            <button
              type="button"
              onClick={() => setSubTab("ledger")}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                subTab === "ledger"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500"
              }`}
            >
              Ledger
            </button>
          </div>

          {subTab === "receipts" && receipts.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {subTab === "receipts" ? (
        <>
          <form
            onSubmit={(e) => void handleLookup(e)}
            className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs sm:flex-row sm:items-center"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={lookupId}
                onChange={(e) => {
                  setLookupId(e.target.value);
                  if (lookupError) setLookupError(null);
                }}
                placeholder="Find a payment by Payment ID..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
            <button
              type="submit"
              disabled={lookingUp || !lookupId.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
            >
              {lookingUp && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Check Status
            </button>
          </form>
          {lookupError && (
            <p className="px-1 text-xs font-medium text-rose-600">{lookupError}</p>
          )}

          {receipts.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-xs">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <Receipt className="h-6 w-6" />
              </div>
              <h2 className="mt-3 text-base font-semibold text-slate-900">
                No payments yet
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Completed bill payments and demo receipts will appear here.
              </p>
              <button
                type="button"
                onClick={onGoPay}
                className="mt-5 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
              >
                Pay a Bill
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xs">
              {receipts.map((item) => {
                const dateLabel = new Date(item.createdAt).toLocaleString(undefined, {
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                });
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectReceipt(item)}
                    className="flex w-full items-center gap-4 px-5 py-4 text-left transition hover:bg-slate-50"
                  >
                    <BillerIcon
                      code={item.billerCode}
                      category={item.category}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-slate-900">
                          {item.billerName}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            item.mode === "Demo"
                              ? "bg-indigo-50 text-indigo-700"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {item.mode}
                        </span>
                        {item.refundStatus && (
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              item.refundStatus === "APPROVED" ||
                              item.refundStatus === "COMPLETED"
                                ? "bg-sky-50 text-sky-700"
                                : item.refundStatus === "REJECTED"
                                  ? "bg-rose-50 text-rose-700"
                                  : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {item.refundStatus === "APPROVED" ||
                            item.refundStatus === "COMPLETED"
                              ? "Refunded"
                              : item.refundStatus === "REJECTED"
                                ? "Refund Rejected"
                                : "Refund Pending"}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {item.accountDisplay} · {dateLabel}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold text-slate-900">
                        {item.totalAmount} EGP
                      </div>
                      <div className="text-[11px] text-slate-400">{item.serviceName}</div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void loadLedger()}
              disabled={loadingLedger}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingLedger ? "animate-spin" : ""}`} />
              Refresh Ledger
            </button>
          </div>
          {ledger.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-xs">
              No wallet ledger transactions recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xs">
              {ledger.map((entry) => {
                const isCredit = entry.direction === "CREDIT";
                return (
                  <div key={entry.id} className="flex items-center gap-3.5 px-5 py-3.5">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isCredit
                          ? "bg-emerald-50 text-emerald-600"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {isCredit ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900">
                        {entry.transactionType} · {entry.entryType}
                      </div>
                      <div className="truncate text-xs text-slate-500">
                        {entry.reason || entry.reference}
                      </div>
                    </div>
                    <div className="text-right">
                      <div
                        className={`text-sm font-bold ${
                          isCredit ? "text-emerald-600" : "text-slate-900"
                        }`}
                      >
                        {isCredit ? "+" : "-"}
                        {Number(entry.amount).toFixed(2)} EGP
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {new Date(entry.createdAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
