import { useEffect, useState } from "react";
import { CheckCircle2, Printer, RefreshCw, X } from "lucide-react";
import { ApiProblemError, paylinkApi } from "../api/client";
import type { ReceiptRecord } from "../types";
import { BillerIcon } from "./BillerIcon";

interface ReceiptModalProps {
  receipt: ReceiptRecord | null;
  customerId?: string;
  onClose: () => void;
  onUpdateReceipt?: (updated: ReceiptRecord) => void;
}

export function ReceiptModal({
  receipt,
  customerId,
  onClose,
  onUpdateReceipt,
}: ReceiptModalProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [refundMsg, setRefundMsg] = useState<string | null>(null);
  const [requestingRefund, setRequestingRefund] = useState(false);

  useEffect(() => {
    setRefreshError(null);
    setRefundMsg(null);
    setRequestingRefund(false);
    setRefreshing(false);
  }, [receipt?.id]);

  if (!receipt) return null;

  const formattedDate = new Date(receipt.createdAt).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  async function handleRefreshStatus() {
    if (!receipt?.paymentId) return;
    setRefreshing(true);
    setRefreshError(null);
    try {
      const latest = await paylinkApi.getPayment(receipt.paymentId);
      const updated: ReceiptRecord = {
        ...receipt,
        referenceNumber: latest.billerReference || receipt.referenceNumber,
        billAmount: latest.billAmount || receipt.billAmount,
        feeAmount: latest.feeAmount || receipt.feeAmount,
        totalAmount: latest.totalAmount || receipt.totalAmount,
        status: latest.state,
      };
      onUpdateReceipt?.(updated);
    } catch (err) {
      if (err instanceof ApiProblemError) {
        setRefreshError(err.problem.detail || "Unable to refresh payment status.");
      } else {
        setRefreshError("Unable to refresh payment status.");
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function handleRequestRefund() {
    if (!receipt?.paymentId || !customerId) return;
    setRequestingRefund(true);
    setRefreshError(null);
    setRefundMsg(null);
    try {
      const req = await paylinkApi.requestRefund({
        paymentId: receipt.paymentId,
        requestedBy: customerId,
        amount: receipt.totalAmount,
        reason: "Customer requested refund via PayLink Web",
      });
      setRefundMsg(`Refund requested (${req.status}) — ID: ${req.id}`);
      onUpdateReceipt?.({
        ...receipt,
        refundId: req.id,
        refundStatus: req.status,
      });
    } catch (err) {
      if (err instanceof ApiProblemError) {
        setRefreshError(err.problem.detail || "Unable to request refund.");
      } else {
        setRefreshError("Unable to request refund.");
      }
    } finally {
      setRequestingRefund(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-200">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <h2 id="receipt-modal-title" className="text-sm font-semibold text-slate-900">
              Payment Receipt
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close receipt"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 py-6">
          <div className="flex flex-col items-center text-center">
            <BillerIcon code={receipt.billerCode} category={receipt.category} size="lg" />
            <div className="mt-3 text-lg font-bold text-slate-900">{receipt.billerName}</div>
            <div className="text-xs text-slate-500">{receipt.serviceName}</div>
            <div className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
              {receipt.totalAmount}{" "}
              <span className="text-base font-medium text-slate-500">EGP</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
              <span
                className={`inline-flex items-center rounded-full px-3 py-0.5 text-xs font-semibold ${
                  receipt.mode === "Demo"
                    ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200"
                    : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                }`}
              >
                {receipt.mode === "Demo"
                  ? "Demo Receipt"
                  : receipt.status
                    ? `Paid · ${receipt.status}`
                    : "Paid"}
              </span>
              {receipt.refundStatus && (
                <span
                  className={`inline-flex items-center rounded-full px-3 py-0.5 text-xs font-semibold ${
                    receipt.refundStatus === "APPROVED" || receipt.refundStatus === "COMPLETED"
                      ? "bg-sky-50 text-sky-700 ring-1 ring-sky-200"
                      : receipt.refundStatus === "REJECTED"
                        ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                        : "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
                  }`}
                >
                  {receipt.refundStatus === "APPROVED" || receipt.refundStatus === "COMPLETED"
                    ? "Refunded"
                    : receipt.refundStatus === "REJECTED"
                      ? "Refund Rejected"
                      : "Refund Pending"}
                </span>
              )}
            </div>
          </div>

          <div className="mt-6 space-y-3 rounded-2xl bg-slate-50 p-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Reference Number</span>
              <span className="font-mono font-semibold text-slate-900">
                {receipt.referenceNumber}
              </span>
            </div>
            {receipt.paymentId && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Payment ID</span>
                <span className="font-mono text-xs font-medium text-slate-700">
                  {receipt.paymentId}
                </span>
              </div>
            )}
            {receipt.refundId && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Refund ID</span>
                <span className="font-mono text-xs font-medium text-slate-700 break-all text-right">
                  {receipt.refundId}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Account</span>
              <span className="font-medium text-slate-900">{receipt.accountDisplay}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Date & Time</span>
              <span className="font-medium text-slate-900">{formattedDate}</span>
            </div>
            <div className="my-2 border-t border-dashed border-slate-200" />
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Bill Amount</span>
              <span className="font-medium text-slate-900">{receipt.billAmount} EGP</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Service Fee</span>
              <span className="font-medium text-slate-900">{receipt.feeAmount} EGP</span>
            </div>
            <div className="flex items-center justify-between pt-1 text-base font-bold text-slate-900">
              <span>Total Paid</span>
              <span>{receipt.totalAmount} EGP</span>
            </div>
          </div>

          {refreshError && (
            <p className="mt-3 text-center text-xs text-rose-600">{refreshError}</p>
          )}
          {refundMsg && (
            <p className="mt-3 text-center text-xs font-medium text-emerald-700">
              {refundMsg}
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            {receipt.mode === "Paid" && receipt.paymentId && (
              <button
                type="button"
                onClick={() => void handleRefreshStatus()}
                disabled={refreshing}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
                Refresh
              </button>
            )}
            {receipt.mode === "Paid" &&
              receipt.paymentId &&
              customerId &&
              receipt.status === "COMPLETED" &&
              !receipt.refundStatus && (
                <button
                  type="button"
                  onClick={() => void handleRequestRefund()}
                  disabled={requestingRefund}
                  className="inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                >
                  {requestingRefund ? "Requesting..." : "Request Refund"}
                </button>
              )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Printer className="h-4 w-4" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
