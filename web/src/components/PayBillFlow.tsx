import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { ApiProblemError, paylinkApi } from "../api/client";
import type {
  AccountDto,
  BillInquiryDto,
  BillerServiceConfigDto,
  BillerSummaryDto,
  PaymentState,
  ReceiptRecord,
  WalletBalanceDto,
} from "../types";
import {
  createIdempotencyKey,
  createReceiptReference,
  estimateFee,
  getBillerMeta,
  getCleanPlaceholder,
  getFriendlyFieldLabel,
  getFriendlyHint,
  getFriendlyValidationMessage,
  getPrimaryInputDisplay,
  getPrimaryInputRaw,
  sortBillersForConsumer,
} from "../utils/billers";
import { BillerIcon } from "./BillerIcon";

interface PayBillFlowProps {
  mockMode: boolean;
  account: AccountDto;
  wallet: WalletBalanceDto | null;
  onOpenTopUp: () => void;
  onOpenVerify: () => void;
  onPaymentSuccess: () => void;
  onReceiptCreated: (receipt: ReceiptRecord) => void;
  onViewActivity: () => void;
}

type FlowStep = "select" | "details" | "summary" | "receipt";

export function PayBillFlow({
  mockMode,
  account,
  wallet,
  onOpenTopUp,
  onOpenVerify,
  onPaymentSuccess,
  onReceiptCreated,
  onViewActivity,
}: PayBillFlowProps) {
  const [billers, setBillers] = useState<BillerSummaryDto[]>([]);
  const [loadingBillers, setLoadingBillers] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [step, setStep] = useState<FlowStep>("select");
  const [selectedBiller, setSelectedBiller] = useState<BillerSummaryDto | null>(null);
  const [selectedServiceId, setSelectedServiceId] = useState<string>("");
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [amount, setAmount] = useState<string>("");

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [checkingBill, setCheckingBill] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [inquiry, setInquiry] = useState<BillInquiryDto | null>(null);

  const [paying, setPaying] = useState(false);
  const [paymentUnavailable, setPaymentUnavailable] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [completedReceipt, setCompletedReceipt] = useState<ReceiptRecord | null>(null);

  async function fetchBillers() {
    setLoadingBillers(true);
    setLoadError(null);
    try {
      const list = await paylinkApi.listBillers(mockMode);
      setBillers(sortBillersForConsumer(list));
    } catch (err) {
      if (err instanceof ApiProblemError) {
        setLoadError(err.problem.detail || "Unable to load billers right now.");
      } else {
        setLoadError("Unable to load billers right now.");
      }
      setBillers([]);
    } finally {
      setLoadingBillers(false);
    }
  }

  useEffect(() => {
    void fetchBillers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mockMode]);

  const activeService: BillerServiceConfigDto | null = useMemo(() => {
    if (!selectedBiller) return null;
    return (
      selectedBiller.services.find((s) => s.serviceId === selectedServiceId) ??
      selectedBiller.services[0] ??
      null
    );
  }, [selectedBiller, selectedServiceId]);

  const summaryAmounts = useMemo(() => {
    if (inquiry) {
      return {
        bill: inquiry.billAmount,
        fee: inquiry.feeAmount,
        total: inquiry.totalAmount,
        verified: true,
      };
    }
    if (!activeService) {
      return { bill: "0.00", fee: "0.00", total: "0.00", verified: false };
    }
    return { ...estimateFee(activeService.category, amount), verified: false };
  }, [inquiry, activeService, amount]);

  function handleSelectBiller(biller: BillerSummaryDto) {
    const firstService = biller.services[0];
    setSelectedBiller(biller);
    setSelectedServiceId(firstService?.serviceId ?? "");
    setInputs({});
    setAmount("");
    setFieldErrors({});
    setCheckError(null);
    setInquiry(null);
    setPaymentUnavailable(false);
    setPaymentError(null);
    setCompletedReceipt(null);
    setStep("details");
  }

  function handleBackToBillers() {
    setStep("select");
    setSelectedBiller(null);
    setFieldErrors({});
    setCheckError(null);
    setInquiry(null);
    setPaymentUnavailable(false);
    setPaymentError(null);
    setCompletedReceipt(null);
  }

  function validateLocally(svc: BillerServiceConfigDto): Record<string, string> {
    const errors: Record<string, string> = {};
    for (const schema of svc.inputFields) {
      const value = (inputs[schema.field] ?? "").trim();
      if (schema.required && !value) {
        errors[schema.field] = `Please enter your ${getFriendlyFieldLabel(schema).toLowerCase()}.`;
      } else if (value && schema.pattern) {
        try {
          if (!new RegExp(schema.pattern).test(value)) {
            errors[schema.field] = getFriendlyValidationMessage(schema);
          }
        } catch {
          // Ignore malformed pattern
        }
      }
    }

    const trimmedAmount = amount.trim();
    const numericAmount = Number(trimmedAmount);
    if (!trimmedAmount) {
      errors.amount = "Please enter the amount you want to pay.";
    } else if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      errors.amount = "Please enter a valid payment amount.";
    } else if (
      numericAmount < Number(svc.minAmount) ||
      numericAmount > Number(svc.maxAmount)
    ) {
      errors.amount = `Amount must be between ${svc.minAmount} and ${svc.maxAmount} EGP.`;
    }
    return errors;
  }

  async function handleCheckBill(e: React.FormEvent) {
    e.preventDefault();
    if (!activeService || !selectedBiller) return;

    setCheckError(null);
    setInquiry(null);
    setPaymentUnavailable(false);
    setPaymentError(null);

    const localErrors = validateLocally(activeService);
    setFieldErrors(localErrors);
    if (Object.keys(localErrors).length > 0) {
      return;
    }

    setCheckingBill(true);
    try {
      const billReference =
        getPrimaryInputRaw(inputs, activeService.inputFields) || activeService.serviceCode;
      const createdInquiry = await paylinkApi.createInquiry(mockMode, {
        customerId: account.id,
        billerCode: selectedBiller.code,
        serviceCode: activeService.serviceCode,
        billReference,
        inputs,
        ...(amount.trim() ? { amount: amount.trim() } : {}),
      });
      setInquiry(createdInquiry);
      setStep("summary");
    } catch (err) {
      if (err instanceof ApiProblemError && err.problem.status === 404 && !err.problem.errorCode) {
        try {
          const result = await paylinkApi.validateInquiry(
            mockMode,
            activeService.serviceId,
            inputs,
            amount.trim(),
          );
          if (!result.valid) {
            const serverErrors: Record<string, string> = {};
            for (const errItem of result.errors ?? []) {
              const schema = activeService.inputFields.find((f) => f.field === errItem.field);
              serverErrors[errItem.field] = schema
                ? getFriendlyValidationMessage(schema)
                : errItem.message;
            }
            setFieldErrors(serverErrors);
            if (Object.keys(serverErrors).length === 0) {
              setCheckError("Please review your bill details and try again.");
            }
            return;
          }
          setStep("summary");
        } catch (valErr) {
          if (valErr instanceof ApiProblemError) {
            setCheckError(valErr.problem.detail || "Unable to verify bill details right now.");
          } else {
            setCheckError("Unable to verify bill details right now.");
          }
        }
        return;
      }

      if (err instanceof ApiProblemError) {
        setCheckError(err.problem.detail || "Unable to verify bill details right now.");
      } else {
        setCheckError("Unable to verify bill details right now.");
      }
    } finally {
      setCheckingBill(false);
    }
  }

  function buildReceipt(
    mode: "Paid" | "Demo",
    overrides?: {
      id?: string;
      paymentId?: string;
      referenceNumber?: string;
      billAmount?: string;
      feeAmount?: string;
      totalAmount?: string;
      createdAt?: string;
      status?: PaymentState;
    },
  ): ReceiptRecord {
    const svc = activeService!;
    const biller = selectedBiller!;
    return {
      id: overrides?.id ?? `rcpt-${Date.now()}`,
      paymentId: overrides?.paymentId,
      referenceNumber:
        overrides?.referenceNumber ?? createReceiptReference(biller.code),
      billerCode: biller.code,
      billerName: biller.name,
      serviceName: svc.serviceName,
      category: svc.category,
      accountDisplay: getPrimaryInputDisplay(inputs, svc.inputFields),
      billAmount: overrides?.billAmount ?? summaryAmounts.bill,
      feeAmount: overrides?.feeAmount ?? summaryAmounts.fee,
      totalAmount: overrides?.totalAmount ?? summaryAmounts.total,
      createdAt: overrides?.createdAt ?? new Date().toISOString(),
      mode,
      status: overrides?.status,
    };
  }

  function handleDemoCheckout() {
    if (!activeService || !selectedBiller) return;
    const receipt = buildReceipt("Demo");
    onReceiptCreated(receipt);
    setCompletedReceipt(receipt);
    setPaymentUnavailable(false);
    setPaymentError(null);
    setStep("receipt");
  }

  async function handleConfirmAndPay() {
    if (!activeService || !selectedBiller) return;

    if (mockMode) {
      handleDemoCheckout();
      return;
    }

    setPaying(true);
    setPaymentError(null);
    setPaymentUnavailable(false);

    try {
      if (!account.walletId) {
        setPaymentError("Your account does not have an active wallet.");
        return;
      }

      const idempotencyKey = createIdempotencyKey();
      const rawRef = getPrimaryInputRaw(inputs, activeService.inputFields);
      const response = await paylinkApi.submitPayment(idempotencyKey, {
        customerId: inquiry?.customerId ?? account.id,
        walletId: account.walletId,
        inquiryId: inquiry?.id ?? activeService.serviceId,
        billReference: inquiry?.billReference ?? (rawRef || activeService.serviceCode),
        inputs,
      });

      const receipt = buildReceipt("Paid", {
        id: response.data.id,
        paymentId: response.data.id,
        referenceNumber:
          response.data.billerReference || createReceiptReference(selectedBiller.code),
        billAmount: response.data.billAmount || summaryAmounts.bill,
        feeAmount: response.data.feeAmount || summaryAmounts.fee,
        totalAmount: response.data.totalAmount || summaryAmounts.total,
        createdAt: response.data.createdAt || new Date().toISOString(),
        status: response.data.state,
      });
      onReceiptCreated(receipt);
      onPaymentSuccess();
      setCompletedReceipt(receipt);
      setStep("receipt");
    } catch (err) {
      if (
        err instanceof ApiProblemError &&
        (err.problem.status === 0 || (err.problem.status === 404 && !err.problem.errorCode))
      ) {
        setPaymentUnavailable(true);
      } else if (err instanceof ApiProblemError) {
        setPaymentError(
          err.problem.detail || "We couldn't complete your payment. Please try again.",
        );
      } else {
        setPaymentError("We couldn't complete your payment. Please try again.");
      }
    } finally {
      setPaying(false);
    }
  }

  if (step === "select") {
    return (
      <div className="space-y-8">
        <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 p-6 text-white shadow-lg">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-300">
                <Wallet className="h-4 w-4" />
                <span>PayLink Wallet · {account.tier === "VERIFIED" ? "Verified (30,000 EGP/day)" : "Basic (5,000 EGP/day)"}</span>
              </div>
              <div className="mt-2 text-3xl font-bold tracking-tight">
                {wallet ? Number(wallet.availableBalance).toFixed(2) : "0.00"}{" "}
                <span className="text-base font-medium text-slate-300">EGP</span>
              </div>
              {wallet && Number(wallet.heldBalance) > 0 && (
                <div className="mt-1 text-xs text-amber-300">
                  Held for pending bills: {Number(wallet.heldBalance).toFixed(2)} EGP
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {account.tier === "BASIC" && (
                <button
                  type="button"
                  onClick={onOpenVerify}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur transition hover:bg-white/20"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                  Verify KYC
                </button>
              )}
              <button
                type="button"
                onClick={onOpenTopUp}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Money
              </button>
            </div>
          </div>
        </div>

        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Pay a Bill
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Select a provider below for instant, verified bill payment.
          </p>
        </div>

        {loadingBillers ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="h-32 animate-pulse rounded-3xl border border-slate-200 bg-white p-6"
              />
            ))}
          </div>
        ) : loadError ? (
          <div className="rounded-3xl border border-rose-200 bg-white p-6 text-center shadow-xs">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-slate-900">
              Couldn&apos;t load billers
            </h2>
            <p className="mt-1 text-sm text-slate-500">{loadError}</p>
            <button
              type="button"
              onClick={() => void fetchBillers()}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
            >
              <RefreshCw className="h-4 w-4" />
              Try Again
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {billers.map((biller) => {
              const firstService = biller.services[0];
              const meta = getBillerMeta(biller.code, firstService?.category);
              return (
                <button
                  key={biller.id}
                  type="button"
                  onClick={() => handleSelectBiller(biller)}
                  className="group flex items-start gap-4 rounded-3xl border border-slate-200/90 bg-white p-5 text-left shadow-xs transition duration-150 hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <BillerIcon
                    code={biller.code}
                    category={firstService?.category}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-bold text-slate-900">
                        {biller.name}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeBg}`}
                      >
                        {meta.categoryLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-500">{meta.tagline}</p>
                    {firstService && (
                      <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
                        <span>
                          {firstService.minAmount} – {firstService.maxAmount} EGP
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 transition group-hover:translate-x-0.5">
                          Pay now
                          <ArrowRight className="h-3.5 w-3.5" />
                        </span>
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          <span>Protected by PayLink instant verification</span>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg">
      <div className="mb-5 flex items-center justify-between">
        <button
          type="button"
          onClick={
            step === "summary"
              ? () => setStep("details")
              : handleBackToBillers
          }
          className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-200/60 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          {step === "summary" ? "Edit Details" : "All Billers"}
        </button>

        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
          <span className={step === "details" ? "text-emerald-600 font-semibold" : ""}>
            1. Details
          </span>
          <span>/</span>
          <span className={step === "summary" ? "text-emerald-600 font-semibold" : ""}>
            2. Confirm
          </span>
          <span>/</span>
          <span className={step === "receipt" ? "text-emerald-600 font-semibold" : ""}>
            3. Receipt
          </span>
        </div>
      </div>

      {selectedBiller && activeService && step === "details" && (
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
          <div className="flex items-center gap-3.5 border-b border-slate-100 pb-5">
            <BillerIcon
              code={selectedBiller.code}
              category={activeService.category}
              size="md"
            />
            <div>
              <h2 className="text-lg font-bold text-slate-900">{selectedBiller.name}</h2>
              <p className="text-xs text-slate-500">{activeService.serviceName}</p>
            </div>
          </div>

          <form onSubmit={(e) => void handleCheckBill(e)} className="mt-6 space-y-5">
            {selectedBiller.services.length > 1 && (
              <div>
                <label className="block text-sm font-semibold text-slate-700">
                  Service Type
                </label>
                <select
                  value={activeService.serviceId}
                  onChange={(e) => {
                    setSelectedServiceId(e.target.value);
                    setFieldErrors({});
                  }}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                >
                  {selectedBiller.services.map((svc) => (
                    <option key={svc.serviceId} value={svc.serviceId}>
                      {svc.serviceName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {activeService.inputFields.map((schema) => {
              const value = inputs[schema.field] ?? "";
              const error = fieldErrors[schema.field];
              return (
                <div key={schema.field}>
                  <label
                    htmlFor={`field-${schema.field}`}
                    className="block text-sm font-semibold text-slate-700"
                  >
                    {getFriendlyFieldLabel(schema)}
                    {!schema.required && (
                      <span className="ml-1.5 text-xs font-normal text-slate-400">
                        (Optional)
                      </span>
                    )}
                  </label>
                  <input
                    id={`field-${schema.field}`}
                    type="text"
                    value={value}
                    onChange={(e) => {
                      const next = e.target.value;
                      setInputs((prev) => ({ ...prev, [schema.field]: next }));
                      if (fieldErrors[schema.field]) {
                        setFieldErrors((prev) => {
                          const copy = { ...prev };
                          delete copy[schema.field];
                          return copy;
                        });
                      }
                    }}
                    placeholder={getCleanPlaceholder(schema)}
                    className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                      error
                        ? "border-rose-300 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-500/20"
                        : "border-slate-200 bg-white focus:border-emerald-500 focus:ring-emerald-500/20"
                    }`}
                  />
                  {error ? (
                    <p className="mt-1.5 text-xs font-medium text-rose-600">{error}</p>
                  ) : (
                    <p className="mt-1.5 text-xs text-slate-400">
                      {getFriendlyHint(schema)}
                    </p>
                  )}
                </div>
              );
            })}

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="field-amount"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Amount (EGP)
                </label>
                <span className="text-xs text-slate-400">
                  Min {activeService.minAmount} – Max {activeService.maxAmount} EGP
                </span>
              </div>
              <div className="relative mt-1.5">
                <input
                  id="field-amount"
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    if (fieldErrors.amount) {
                      setFieldErrors((prev) => {
                        const copy = { ...prev };
                        delete copy.amount;
                        return copy;
                      });
                    }
                  }}
                  placeholder="e.g., 150.00"
                  className={`w-full rounded-xl border px-3.5 py-2.5 pr-14 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                    fieldErrors.amount
                      ? "border-rose-300 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-500/20"
                      : "border-slate-200 bg-white focus:border-emerald-500 focus:ring-emerald-500/20"
                  }`}
                />
                <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-xs font-semibold text-slate-400">
                  EGP
                </span>
              </div>
              {fieldErrors.amount && (
                <p className="mt-1.5 text-xs font-medium text-rose-600">
                  {fieldErrors.amount}
                </p>
              )}
            </div>

            {checkError && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{checkError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={checkingBill}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {checkingBill ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Checking Bill...
                </>
              ) : (
                <>
                  Check Bill
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        </div>
      )}

      {selectedBiller && activeService && step === "summary" && (
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
          <div className="flex items-center gap-3.5">
            <BillerIcon
              code={selectedBiller.code}
              category={activeService.category}
              size="md"
            />
            <div>
              <h2 className="text-lg font-bold text-slate-900">Review & Confirm</h2>
              <p className="text-xs text-slate-500">
                Double-check your payment summary before paying
              </p>
            </div>
          </div>

          <div className="mt-6 space-y-3 rounded-2xl bg-slate-50 p-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Biller</span>
              <span className="font-semibold text-slate-900">{selectedBiller.name}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Service</span>
              <span className="font-medium text-slate-900">{activeService.serviceName}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Account</span>
              <span className="font-medium text-slate-900">
                {getPrimaryInputRaw(inputs, activeService.inputFields)}
              </span>
            </div>
            <div className="my-2 border-t border-dashed border-slate-200" />
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Bill Amount</span>
              <span className="font-medium text-slate-900">{summaryAmounts.bill} EGP</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">
                {summaryAmounts.verified ? "Service Fee" : "Service Fee (est.)"}
              </span>
              <span className="font-medium text-slate-900">{summaryAmounts.fee} EGP</span>
            </div>
            <div className="flex items-center justify-between pt-1 text-base font-bold text-slate-900">
              <span>Total</span>
              <span>{summaryAmounts.total} EGP</span>
            </div>
          </div>

          {paymentUnavailable && (
            <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <div className="flex items-start gap-2.5">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div className="text-xs text-amber-900">
                  <p className="font-semibold">
                    Live payments are temporarily unavailable in this environment
                  </p>
                  <p className="mt-1 text-amber-700">
                    You can still preview the full receipt experience with a local demo checkout.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDemoCheckout}
                className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
              >
                Try Demo Checkout
              </button>
            </div>
          )}

          {paymentError && (
            <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{paymentError}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleConfirmAndPay()}
            disabled={paying}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {paying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Processing Payment...
              </>
            ) : (
              <>Confirm & Pay {summaryAmounts.total} EGP</>
            )}
          </button>
        </div>
      )}

      {step === "receipt" && completedReceipt && (
        <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h2 className="mt-4 text-xl font-bold text-slate-900">
            {completedReceipt.mode === "Demo" ? "Demo Payment Complete" : "Payment Successful"}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {completedReceipt.billerName} — {completedReceipt.serviceName}
          </p>

          <div className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
            {completedReceipt.totalAmount}{" "}
            <span className="text-base font-medium text-slate-500">EGP</span>
          </div>
          <span
            className={`mt-2 inline-flex items-center rounded-full px-3 py-0.5 text-xs font-semibold ${
              completedReceipt.mode === "Demo"
                ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200"
                : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
            }`}
          >
            {completedReceipt.mode === "Demo" ? "Demo" : "Paid"}
          </span>

          <div className="mt-6 space-y-2.5 rounded-2xl bg-slate-50 p-4 text-left text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Reference</span>
              <span className="font-mono font-semibold text-slate-900">
                {completedReceipt.referenceNumber}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Account</span>
              <span className="font-medium text-slate-900">
                {completedReceipt.accountDisplay}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Bill + Fee</span>
              <span className="font-medium text-slate-900">
                {completedReceipt.billAmount} + {completedReceipt.feeAmount} EGP
              </span>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={handleBackToBillers}
              className="flex-1 rounded-2xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
            >
              Pay Another Bill
            </button>
            <button
              type="button"
              onClick={onViewActivity}
              className="flex-1 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              View Receipts
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
