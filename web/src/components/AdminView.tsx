import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  FileSpreadsheet,
  Percent,
  RefreshCw,
  ShieldAlert,
  Tag,
} from "lucide-react";
import { ApiProblemError, paylinkApi } from "../api/client";
import type {
  BillerSummaryDto,
  FeeConfigurationDto,
  FraudBlockDto,
  FraudLimitsDto,
  PromotionDto,
} from "../types";

interface AdminViewProps {
  actorId: string;
}

type AdminSection = "fees" | "fraud" | "operations";

export function AdminView({ actorId }: AdminViewProps) {
  const [section, setSection] = useState<AdminSection>("fees");
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const [billers, setBillers] = useState<BillerSummaryDto[]>([]);
  const [fees, setFees] = useState<FeeConfigurationDto[]>([]);
  const [promotions, setPromotions] = useState<PromotionDto[]>([]);
  const [limits, setLimits] = useState<FraudLimitsDto | null>(null);
  const [blocks, setBlocks] = useState<FraudBlockDto[]>([]);

  const [promoBillerId, setPromoBillerId] = useState("");
  const [promoStart, setPromoStart] = useState(
    new Date().toISOString().slice(0, 16),
  );
  const [promoEnd, setPromoEnd] = useState(
    new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 16),
  );

  const [blockCustomerId, setBlockCustomerId] = useState("");
  const [blockReason, setBlockReason] = useState("Suspicious activity review");

  const [resolvePaymentId, setResolvePaymentId] = useState("");
  const [resolveOutcome, setResolveOutcome] = useState<"CONFIRMED" | "REFUSED">("CONFIRMED");
  const [refundId, setRefundId] = useState("");
  const [refundReason, setRefundReason] = useState("Approved after review");
  const [settlementBiller, setSettlementBiller] = useState("ELECTROCO");
  const [settlementRef, setSettlementRef] = useState("ELEC-REF-001");
  const [settlementAmount, setSettlementAmount] = useState("182.50");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [b, f, p, l, bl] = await Promise.all([
        paylinkApi.listBillers(false),
        paylinkApi.listFees(actorId),
        paylinkApi.listPromotions(actorId),
        paylinkApi.getFraudLimits(actorId),
        paylinkApi.listFraudBlocks(actorId),
      ]);
      setBillers(b);
      setFees(f);
      setPromotions(p);
      setLimits(l);
      setBlocks(bl);
      if (!promoBillerId && b[0]) {
        setPromoBillerId(b[0].id);
      }
    } catch (err) {
      setBanner({
        kind: "err",
        text: err instanceof ApiProblemError ? err.problem.detail : "Failed to load admin data.",
      });
    } finally {
      setLoading(false);
    }
  }, [actorId, promoBillerId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleSaveLimits(e: React.FormEvent) {
    e.preventDefault();
    if (!limits) return;
    setBanner(null);
    try {
      const updated = await paylinkApi.updateFraudLimits(limits, actorId);
      setLimits(updated);
      setBanner({ kind: "ok", text: "Fraud & daily payment limits updated." });
    } catch (err) {
      setBanner({
        kind: "err",
        text: err instanceof ApiProblemError ? err.problem.detail : "Failed to update limits.",
      });
    }
  }

  async function handleCreatePromo(e: React.FormEvent) {
    e.preventDefault();
    if (!promoBillerId) return;
    setBanner(null);
    try {
      await paylinkApi.setPromotion(
        {
          billerId: promoBillerId,
          startDate: new Date(promoStart).toISOString(),
          endDate: new Date(promoEnd).toISOString(),
          isActive: true,
        },
        actorId,
      );
      setBanner({ kind: "ok", text: "Zero-fee promotion saved." });
      await loadAll();
    } catch (err) {
      setBanner({
        kind: "err",
        text: err instanceof ApiProblemError ? err.problem.detail : "Failed to save promotion.",
      });
    }
  }

  async function handleBlockCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!blockCustomerId.trim()) return;
    setBanner(null);
    try {
      await paylinkApi.blockAccount(
        { customerId: blockCustomerId.trim(), reason: blockReason.trim() },
        actorId,
      );
      setBlockCustomerId("");
      setBanner({ kind: "ok", text: "Account blocked." });
      await loadAll();
    } catch (err) {
      setBanner({
        kind: "err",
        text: err instanceof ApiProblemError ? err.problem.detail : "Failed to block account.",
      });
    }
  }

  async function handleUnblock(id: string) {
    setBanner(null);
    try {
      await paylinkApi.unblockAccount(id, actorId);
      setBanner({ kind: "ok", text: "Account unblocked." });
      await loadAll();
    } catch (err) {
      setBanner({
        kind: "err",
        text: err instanceof ApiProblemError ? err.problem.detail : "Failed to unblock account.",
      });
    }
  }

  async function handleToggleBiller(b: BillerSummaryDto) {
    setBanner(null);
    try {
      await paylinkApi.toggleBillerStatus(b.id, !b.isActive, actorId);
      setBanner({
        kind: "ok",
        text: `${b.name} ${!b.isActive ? "enabled" : "disabled"}.`,
      });
      await loadAll();
    } catch (err) {
      setBanner({
        kind: "err",
        text: err instanceof ApiProblemError ? err.problem.detail : "Failed to update biller.",
      });
    }
  }

  async function handleResolveUnknown(e: React.FormEvent) {
    e.preventDefault();
    if (!resolvePaymentId.trim()) return;
    setBanner(null);
    try {
      const res = await paylinkApi.resolveUnknownPayment(
        resolvePaymentId.trim(),
        { outcome: resolveOutcome, reason: "Resolved via Admin Console" },
        actorId,
      );
      setBanner({ kind: "ok", text: `Payment ${res.id} resolved to ${res.state}.` });
      setResolvePaymentId("");
    } catch (err) {
      setBanner({
        kind: "err",
        text: err instanceof ApiProblemError ? err.problem.detail : "Failed to resolve payment.",
      });
    }
  }

  async function handleRefundDecision(decision: "approve" | "reject") {
    if (!refundId.trim()) return;
    setBanner(null);
    try {
      const res =
        decision === "approve"
          ? await paylinkApi.approveRefund(refundId.trim(), refundReason.trim(), actorId)
          : await paylinkApi.rejectRefund(refundId.trim(), refundReason.trim(), actorId);
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (!k?.startsWith("paylink_recent_activity_v1_")) continue;
          const raw = localStorage.getItem(k);
          if (!raw) continue;
          const list = JSON.parse(raw) as Array<{ refundId?: string; refundStatus?: string }>;
          let changed = false;
          const updated = list.map((item) => {
            if (item.refundId === res.id) {
              changed = true;
              return { ...item, refundStatus: res.status };
            }
            return item;
          });
          if (changed) {
            localStorage.setItem(k, JSON.stringify(updated));
          }
        }
      } catch {
        // Ignore storage errors
      }
      setBanner({ kind: "ok", text: `Refund ${res.id.slice(0, 8)}… marked ${res.status}.` });
      setRefundId("");
    } catch (err) {
      setBanner({
        kind: "err",
        text: err instanceof ApiProblemError ? err.problem.detail : "Refund decision failed.",
      });
    }
  }

  async function handleImportSettlement(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      await paylinkApi.importSettlement(
        {
          billerCode: settlementBiller,
          settlementDate: new Date().toISOString().slice(0, 10),
          fileName: `${settlementBiller.toLowerCase()}-settlement.csv`,
          records: [
            {
              billerReference: settlementRef.trim(),
              amount: settlementAmount.trim(),
              billerStatus: "CONFIRMED",
            },
          ],
        },
        actorId,
      );
      setBanner({ kind: "ok", text: "Settlement batch imported & reconciled." });
    } catch (err) {
      setBanner({
        kind: "err",
        text: err instanceof ApiProblemError ? err.problem.detail : "Settlement import failed.",
      });
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Operations & Rules
          </h1>
          <p className="text-xs text-slate-500">
            Manage live fees, promotions, fraud limits, billers, and settlements
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Sync
        </button>
      </div>

      <div className="flex flex-wrap gap-1 rounded-2xl bg-slate-100 p-1">
        {[
          { id: "fees", label: "Fees & Promos", icon: Percent },
          { id: "fraud", label: "Fraud & Limits", icon: ShieldAlert },
          { id: "operations", label: "Billers & Settlement", icon: FileSpreadsheet },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id as AdminSection)}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
              section === id
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-500 hover:text-slate-900"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {banner && (
        <div
          className={`flex items-center gap-2 rounded-2xl border p-3.5 text-xs font-medium ${
            banner.kind === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {banner.kind === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {section === "fees" && (
        <div className="space-y-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900">Active Fee Strategies</h2>
            <div className="mt-3 divide-y divide-slate-100">
              {fees.map((f) => (
                <div key={f.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <span className="font-semibold text-slate-900">{f.strategyType}</span>
                    <span className="ml-2 font-mono text-slate-400">
                      {f.serviceId.slice(0, 8)}…
                    </span>
                  </div>
                  <div className="font-medium text-slate-700">
                    {f.strategyType === "FIXED" && `${f.fixedFee} EGP`}
                    {f.strategyType === "PERCENTAGE_MIN" &&
                      `${f.percentageRate}% (min ${f.minFee} EGP)`}
                    {f.strategyType === "TIERED" &&
                      `≤${f.tierThreshold}: ${f.feeUpToThreshold} EGP / >${f.tierThreshold}: ${f.feeAboveThreshold} EGP`}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => void handleCreatePromo(e)}
            className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
          >
            <div className="flex items-center gap-2">
              <Tag className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-900">Zero-Fee Promotion Window</h2>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <select
                value={promoBillerId}
                onChange={(e) => setPromoBillerId(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
              >
                {billers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <input
                type="datetime-local"
                value={promoStart}
                onChange={(e) => setPromoStart(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
              />
              <input
                type="datetime-local"
                value={promoEnd}
                onChange={(e) => setPromoEnd(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Activate Promotion
            </button>
            {promotions.length > 0 && (
              <div className="pt-2 text-xs text-slate-500">
                Active windows: {promotions.filter((p) => p.isActive).length}
              </div>
            )}
          </form>
        </div>
      )}

      {section === "fraud" && (
        <div className="space-y-5">
          {limits && (
            <form
              onSubmit={(e) => void handleSaveLimits(e)}
              className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
            >
              <h2 className="text-sm font-bold text-slate-900">Runtime Fraud & Payment Limits</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <label className="text-[11px] font-semibold text-slate-500">Basic Daily (EGP)</label>
                  <input
                    value={limits.basicDailyLimit}
                    onChange={(e) => setLimits({ ...limits, basicDailyLimit: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-500">Verified Daily (EGP)</label>
                  <input
                    value={limits.verifiedDailyLimit}
                    onChange={(e) => setLimits({ ...limits, verifiedDailyLimit: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-500">Max Single (EGP)</label>
                  <input
                    value={limits.maxPaymentAmount}
                    onChange={(e) => setLimits({ ...limits, maxPaymentAmount: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Save Limits
              </button>
            </form>
          )}

          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <Ban className="h-4 w-4 text-rose-600" />
              <h2 className="text-sm font-bold text-slate-900">Account Blocks</h2>
            </div>
            <form onSubmit={(e) => void handleBlockCustomer(e)} className="flex flex-col gap-2 sm:flex-row">
              <input
                value={blockCustomerId}
                onChange={(e) => setBlockCustomerId(e.target.value)}
                placeholder="Customer UUID"
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <input
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                placeholder="Reason"
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Block
              </button>
            </form>
            <div className="divide-y divide-slate-100">
              {blocks.map((bl) => (
                <div key={bl.id} className="flex items-center justify-between py-2 text-xs">
                  <div>
                    <span className="font-mono text-slate-800">{bl.customerId.slice(0, 12)}…</span>
                    <span className="ml-2 text-slate-500">{bl.reason}</span>
                  </div>
                  {bl.isActive && (
                    <button
                      type="button"
                      onClick={() => void handleUnblock(bl.id)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Unblock
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {section === "operations" && (
        <div className="space-y-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900">Biller Availability</h2>
            <div className="mt-3 divide-y divide-slate-100">
              {billers.map((b) => (
                <div key={b.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <span className="font-semibold text-slate-900">{b.name}</span>
                    <span className="ml-2 text-slate-400">{b.protocol}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleToggleBiller(b)}
                    className={`rounded-xl px-3 py-1 font-semibold ${
                      b.isActive
                        ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {b.isActive ? "Active" : "Disabled"}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => void handleResolveUnknown(e)}
            className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
          >
            <h2 className="text-sm font-bold text-slate-900">Resolve UNKNOWN Payment</h2>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={resolvePaymentId}
                onChange={(e) => setResolvePaymentId(e.target.value)}
                placeholder="Payment UUID"
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <select
                value={resolveOutcome}
                onChange={(e) => setResolveOutcome(e.target.value as "CONFIRMED" | "REFUSED")}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="CONFIRMED">CONFIRMED</option>
                <option value="REFUSED">REFUSED</option>
              </select>
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Resolve
              </button>
            </div>
          </form>

          <form
            onSubmit={(e) => void handleImportSettlement(e)}
            className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
          >
            <h2 className="text-sm font-bold text-slate-900">Daily Settlement Reconciliation</h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <select
                value={settlementBiller}
                onChange={(e) => setSettlementBiller(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="ELECTROCO">ELECTROCO</option>
                <option value="AQUACO">AQUACO</option>
                <option value="TOPUPNET">TOPUPNET</option>
                <option value="NETCO">NETCO</option>
              </select>
              <input
                value={settlementRef}
                onChange={(e) => setSettlementRef(e.target.value)}
                placeholder="Biller Reference"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <input
                value={settlementAmount}
                onChange={(e) => setSettlementAmount(e.target.value)}
                placeholder="Amount"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Import & Reconcile
            </button>
          </form>

          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Approve / Reject Refund Request</h2>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={refundId}
                onChange={(e) => setRefundId(e.target.value)}
                placeholder="Refund Request UUID"
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <input
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Decision reason"
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleRefundDecision("approve")}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Approve Refund
              </button>
              <button
                type="button"
                onClick={() => void handleRefundDecision("reject")}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Reject Refund
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
