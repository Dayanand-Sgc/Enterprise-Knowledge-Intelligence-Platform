import React, { useEffect, useState } from "react";
import { ArrowRight, Lock, ShieldCheck } from "lucide-react";
import { api, setAuthToken } from "../api";
import type { Department, SafeUser } from "../types";

interface AuthViewProps {
  onAuthenticated: (user: SafeUser) => void;
}

const DEPARTMENTS: Department[] = [
  "Engineering",
  "Human Resources",
  "Operations",
  "Finance",
  "Executive",
];

const ROLE_SCOPE_SUMMARY: Record<string, string> = {
  admin: "Full access · All 6 docs including M&A and Finance",
  manager: "Engineering & Public · 4 docs (no Executive/Finance)",
  employee: "Public & Internal only · 2 docs (strictly isolated)",
};

export function AuthView({ onAuthenticated }: AuthViewProps) {
  const [personas, setPersonas] = useState<SafeUser[]>([]);
  const [mode, setMode] = useState<"sandbox" | "login" | "register">("sandbox");
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [department, setDepartment] = useState<Department>("Engineering");

  useEffect(() => {
    api
      .getPersonas()
      .then((res) => setPersonas(res.personas))
      .catch(() => setPersonas([]));
  }, []);

  const handleDemoSignIn = async (personaId: string) => {
    setError(null);
    setLoadingId(personaId);
    try {
      const res = await api.demoLogin(personaId);
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setLoadingId(null);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.login(email, password);
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.register({ name, email, password, department });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#F8FAFC]">
      {/* Left editorial architectural panel */}
      <div className="relative hidden lg:flex lg:col-span-5 flex-col justify-between overflow-hidden bg-[#0F172A] text-white p-10">
        <img
          src="/src/assets/images/signin_architecture_1798569496843.jpg"
          alt="Modern enterprise knowledge atrium"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/95 via-[#0F172A]/55 to-[#0F172A]/45" />

        <div className="relative z-10 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15 backdrop-blur-sm border border-white/20">
            <ShieldCheck className="h-5 w-5 text-white" />
          </div>
          <span className="font-display text-lg font-semibold tracking-tight">VaultIQ</span>
        </div>

        <div className="relative z-10 space-y-5 max-w-md">
          <h1
            className="font-display text-[32px] leading-[1.15] font-semibold tracking-tight text-white"
            style={{ textWrap: "balance" }}
          >
            Enterprise knowledge, bounded by every permission.
          </h1>
          <p className="text-[15px] leading-relaxed text-slate-200">
            Ask natural-language questions across internal PDFs, runbooks, policies, and ledgers. Authorization is strictly enforced at retrieval before context ever reaches the model.
          </p>
          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/15 text-xs text-slate-200">
            <div>
              <div className="font-mono text-lg font-semibold text-white tabular-nums">RBAC</div>
              <div className="text-slate-300 mt-0.5">Pre-LLM filtering</div>
            </div>
            <div>
              <div className="font-mono text-lg font-semibold text-white tabular-nums">Hybrid</div>
              <div className="text-slate-300 mt-0.5">Vector + BM25 RRF</div>
            </div>
            <div>
              <div className="font-mono text-lg font-semibold text-white tabular-nums">Grounded</div>
              <div className="text-slate-300 mt-0.5">Inline page citations</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right authentication workspace */}
      <div className="lg:col-span-7 flex flex-col justify-center items-center px-6 py-12 sm:px-10">
        <div className="w-full max-w-[490px] space-y-7">
          <div className="flex items-center justify-between lg:hidden pb-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#1D4ED8]" />
              <span className="font-display text-lg font-semibold text-[#0F172A]">VaultIQ</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <h2 className="font-display text-[26px] font-semibold tracking-tight text-[#0F172A]">
              Access Enterprise Knowledge
            </h2>
            <p className="text-[14.5px] text-[#475569]">
              Choose a sample role to test permission-aware retrieval immediately, or sign in with your own account.
            </p>
          </div>

          {/* Interactive segmented control */}
          <div className="flex items-center gap-1 p-1 bg-[#EEF2F6] rounded-lg w-full">
            <button
              type="button"
              onClick={() => {
                setMode("sandbox");
                setError(null);
              }}
              className={`flex-1 py-2 px-3 text-[13px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === "sandbox"
                  ? "bg-white text-[#0F172A] shadow-sm"
                  : "text-[#475569] hover:text-[#0F172A]"
              }`}
            >
              Sample Roles
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`flex-1 py-2 px-3 text-[13px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === "login"
                  ? "bg-white text-[#0F172A] shadow-sm"
                  : "text-[#475569] hover:text-[#0F172A]"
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
              className={`flex-1 py-2 px-3 text-[13px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === "register"
                  ? "bg-white text-[#0F172A] shadow-sm"
                  : "text-[#475569] hover:text-[#0F172A]"
              }`}
            >
              Register
            </button>
          </div>

          {error && (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13.5px] text-[#991B1B]">
              {error}
            </div>
          )}

          {mode === "sandbox" && (
            <div className="space-y-3">
              {personas.map((persona) => (
                <button
                  key={persona.id}
                  type="button"
                  disabled={loadingId !== null}
                  onClick={() => handleDemoSignIn(persona.id)}
                  className="group w-full flex items-center gap-4 rounded-xl border border-[#E2E8F0] bg-white p-4 text-left transition-all hover:border-[#1D4ED8]/45 hover:bg-[#F8FAFF] disabled:opacity-60 cursor-pointer"
                >
                  <img
                    src={persona.avatarUrl}
                    alt={persona.name}
                    referrerPolicy="no-referrer"
                    className="h-12 w-12 rounded-full object-cover shrink-0 bg-[#E2E8F0]"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-display font-semibold text-[15px] text-[#0F172A] truncate">
                        {persona.name}
                      </span>
                      <span className="text-[12px] text-[#64748B] capitalize shrink-0">
                        · {persona.role}
                      </span>
                    </div>
                    <div className="text-[13px] text-[#475569] truncate">
                      {persona.title} · {persona.department}
                    </div>
                    <div className="text-[12px] text-[#64748B] mt-1">
                      {ROLE_SCOPE_SUMMARY[persona.role]}
                    </div>
                  </div>
                  <div className="shrink-0 text-[#94A3B8] group-hover:text-[#1D4ED8] transition-colors">
                    {loadingId === persona.id ? (
                      <span className="text-xs font-medium text-[#1D4ED8]">Opening…</span>
                    ) : (
                      <ArrowRight className="h-4 w-4" />
                    )}
                  </div>
                </button>
              ))}
              <p className="flex items-center gap-2 text-[12px] text-[#64748B] pt-2">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                Sessions use server-signed JWT tokens held in memory only.
              </p>
            </div>
          )}

          {mode === "login" && (
            <form onSubmit={handleLogin} className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-6">
              <div>
                <label className="block text-[13px] font-medium text-[#0F172A] mb-1.5">Work Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#0F172A] mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? "Signing in…" : "Sign In"}
              </button>
            </form>
          )}

          {mode === "register" && (
            <form onSubmit={handleRegister} className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-6">
              <div>
                <label className="block text-[13px] font-medium text-[#0F172A] mb-1.5">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#0F172A] mb-1.5">Work Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="aarav@company.com"
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[13px] font-medium text-[#0F172A] mb-1.5">Department</label>
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value as Department)}
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2.5 text-[14px] text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-[#0F172A] mb-1.5">Password (8+ chars)</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
                  />
                </div>
              </div>
              <p className="text-[12px] text-[#64748B]">
                New accounts start with standard Employee least-privilege access. Administrators can adjust roles in the Admin Panel.
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? "Creating account…" : "Create Employee Account"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
