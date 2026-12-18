import { useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  Phone,
  ShieldCheck,
  User,
} from "lucide-react";
import { ApiProblemError, paylinkApi } from "../api/client";
import type { AccountDto, HealthCheckStatus } from "../types";

interface AuthScreenProps {
  health: HealthCheckStatus;
  onAuthenticated: (account: AccountDto) => void;
}

export function AuthScreen({ health, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<"signin" | "register" | "admin">("signin");
  const [phoneNumber, setPhoneNumber] = useState("+201099999999");
  const [fullName, setFullName] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [role, setRole] = useState<"CUSTOMER" | "AGENT">("CUSTOMER");
  const [adminUser, setAdminUser] = useState("");
  const [adminPass, setAdminPass] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    const query = phoneNumber.trim();
    if (!query) {
      setError("Please enter your phone number or name.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const results = await paylinkApi.searchAccounts(query);
      const exact = results.find((a) => a.phoneNumber === query) ?? results[0];
      if (!exact) {
        setError(
          "No account found with that phone number. Switch to Create Account to register.",
        );
        return;
      }
      onAuthenticated(exact);
    } catch (err) {
      if (err instanceof ApiProblemError) {
        setError(err.problem.detail || "Unable to sign in right now.");
      } else {
        setError("Unable to sign in right now.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim() || !phoneNumber.trim()) {
      setError("Please enter your full name and phone number.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const created = await paylinkApi.registerAccount({
        phoneNumber: phoneNumber.trim(),
        fullName: fullName.trim(),
        ...(nationalId.trim() ? { nationalId: nationalId.trim() } : {}),
        role,
      });
      if (created.walletId) {
        await paylinkApi.topUpWallet({
          walletId: created.walletId,
          amount: "1000.00",
          reference: `WELCOME-${Date.now()}`,
          source: "SIMULATED_CARD",
        });
      }
      onAuthenticated(created);
    } catch (err) {
      if (err instanceof ApiProblemError) {
        setError(err.problem.detail || "Unable to create account.");
      } else {
        setError("Unable to create account.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleAdminSignIn(e: React.FormEvent) {
    e.preventDefault();
    if (adminUser.trim() !== "admin" || adminPass !== "admin") {
      setError("Invalid admin credentials.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const adminPhone = "+201000000000";
      const found = await paylinkApi.searchAccounts(adminPhone);
      let adminAccount = found.find((a) => a.phoneNumber === adminPhone);
      if (!adminAccount) {
        adminAccount = await paylinkApi.registerAccount({
          phoneNumber: adminPhone,
          fullName: "System Administrator",
          role: "CUSTOMER",
        });
      }
      onAuthenticated({
        ...adminAccount,
        fullName: "System Administrator",
        role: "ADMIN",
      });
    } catch (err) {
      if (err instanceof ApiProblemError) {
        setError(err.problem.detail || "Unable to sign in as admin.");
      } else {
        setError("Unable to sign in as admin.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickDemoSignIn() {
    setLoading(true);
    setError(null);
    try {
      const demo = await paylinkApi.ensureCustomerWallet("100");
      const account = await paylinkApi.getAccount(demo.customerId);
      onAuthenticated(account);
    } catch (err) {
      if (err instanceof ApiProblemError) {
        setError(err.problem.detail || "Unable to connect to PayLink.");
      } else {
        setError("Unable to connect to PayLink.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-gradient-to-br from-slate-50 via-emerald-50/30 to-slate-100 px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-2xl font-extrabold text-white shadow-md">
            P
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
            Welcome to PayLink
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Instant utility bills, digital wallet, and verified receipts
          </p>
          <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-600 shadow-xs ring-1 ring-slate-200">
            <span
              className={`h-2 w-2 rounded-full ${
                health.up ? "bg-emerald-500" : "bg-rose-500"
              }`}
            />
            {health.up ? "PayLink Network Online" : "PayLink Network Offline"}
          </div>
        </div>

        <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xl shadow-slate-200/50 sm:p-8">
          <div className="grid grid-cols-3 rounded-2xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setError(null);
              }}
              className={`rounded-xl py-2 text-xs font-semibold transition ${
                mode === "signin"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-900"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`rounded-xl py-2 text-xs font-semibold transition ${
                mode === "register"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-900"
              }`}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("admin");
                setError(null);
              }}
              className={`rounded-xl py-2 text-xs font-semibold transition ${
                mode === "admin"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-900"
              }`}
            >
              Admin
            </button>
          </div>

          {mode === "signin" ? (
            <form onSubmit={(e) => void handleSignIn(e)} className="mt-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700">
                  Phone Number or Name
                </label>
                <div className="relative mt-1.5">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="+201012345678"
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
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
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    Continue
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              <div className="relative py-2">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-2 text-slate-400">or</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleQuickDemoSignIn()}
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Quick Sign In (Pre-funded Customer Wallet)
              </button>
            </form>
          ) : mode === "admin" ? (
            <form onSubmit={(e) => void handleAdminSignIn(e)} className="mt-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700">
                  Admin Username
                </label>
                <input
                  type="text"
                  value={adminUser}
                  onChange={(e) => setAdminUser(e.target.value)}
                  placeholder="admin"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700">
                  Password
                </label>
                <input
                  type="password"
                  value={adminPass}
                  onChange={(e) => setAdminPass(e.target.value)}
                  placeholder="•••••"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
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
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
              >
                Sign In as Admin
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleRegister(e)} className="mt-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700">
                  Full Name
                </label>
                <div className="relative mt-1.5">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Sara Ahmed"
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700">
                  Phone Number
                </label>
                <div className="relative mt-1.5">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="+201012345678"
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    National ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={nationalId}
                    onChange={(e) => setNationalId(e.target.value)}
                    placeholder="14 digits (KYC)"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Account Type
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as "CUSTOMER" | "AGENT")}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  >
                    <option value="CUSTOMER">Customer</option>
                    <option value="AGENT">Agent (40% fee)</option>
                  </select>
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
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    Create Account & Start
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
          )}
        </div>

        <div className="mt-6 flex items-center justify-center gap-4 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Lock className="h-3.5 w-3.5 text-emerald-600" />
            Atomic Ledger
          </span>
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Fraud Protected
          </span>
        </div>
      </div>
    </div>
  );
}
