import { useState } from "react";
import { ChevronRight, Loader2, Receipt, Search, Trash2 } from "lucide-react";
import { ApiProblemError, paylinkApi } from "../api/client";
import type { BillerCategory, ReceiptRecord } from "../types";
import { createReceiptReference } from "../utils/billers";
import { BillerIcon } from "./BillerIcon";

interface RecentActivityViewProps {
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
  receipts,
  onSelectReceipt,
  onSaveReceipt,
  onClearHistory,
  onGoPay,
}: RecentActivityViewProps) {
  const [lookupId, setLookupId] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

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
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Recent Activity
          </h1>
          <p className="text-xs text-slate-500">
            Click any payment to view or print its receipt
          </p>
        </div>

        {receipts.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>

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
          <h2 className="mt-3 text-base font-semibold text-slate-900">No payments yet</h2>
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
                <BillerIcon code={item.billerCode} category={item.category} size="sm" />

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
    </div>
  );
}
