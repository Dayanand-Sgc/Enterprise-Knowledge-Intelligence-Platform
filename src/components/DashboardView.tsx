import React, { useEffect, useState } from "react";
import { ArrowRight, RefreshCw } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api";
import type { AppRoute, DashboardOverview, SafeUser } from "../types";

interface DashboardViewProps {
  user: SafeUser;
  onNavigate: (route: AppRoute) => void;
}

export function DashboardView({ user, onNavigate }: DashboardViewProps) {
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getDashboard();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load overview metrics.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [user.id, user.role]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-[108px] rounded-xl border border-[#E2E8F0] bg-white animate-pulse" />
          ))}
        </div>
        <div className="h-[320px] rounded-xl border border-[#E2E8F0] bg-white animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-6 text-[14px] text-[#991B1B] flex items-center justify-between">
        <span>{error || "Unable to retrieve dashboard data."}</span>
        <button
          type="button"
          onClick={() => void load()}
          className="px-3.5 py-2 rounded-lg bg-white border border-[#FCA5A5] text-[13px] font-medium text-[#991B1B] cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const { stats, activityTrend, departmentBreakdown, topDocuments, recentAudit, lastEvalReport } = data;
  const hiddenCount = Math.max(0, stats.totalDocuments - stats.authorizedDocuments);

  return (
    <div className="space-y-7">
      {/* Header summary row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-[24px] font-semibold tracking-tight text-[#0F172A]">
            Welcome back, {user.name.split(" ")[0]}
          </h2>
          <p className="text-[14px] text-[#475569] mt-1">
            Role scope: <span className="capitalize font-medium text-[#0F172A]">{user.role}</span> · {user.department} ·{" "}
            {stats.authorizedDocuments} of {stats.totalDocuments} enterprise documents authorized
            {hiddenCount > 0 ? ` (${hiddenCount} restricted hidden)` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E2E8F0] bg-white text-[13px] font-medium text-[#334155] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => onNavigate("assistant")}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1D4ED8] text-[13px] font-medium text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ask Assistant
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 4-column flat KPI grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="text-[12.5px] font-medium text-[#64748B]">Authorized Documents</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-[28px] font-semibold tracking-tight text-[#0F172A] tabular-nums">
              {stats.authorizedDocuments}
            </span>
            <span className="text-[13px] text-[#64748B] tabular-nums">/ {stats.totalDocuments} total</span>
          </div>
          <div className="mt-1.5 text-[12px] text-[#64748B]">
            {hiddenCount > 0 ? `${hiddenCount} restricted by RBAC` : "Full workspace visibility"}
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="text-[12.5px] font-medium text-[#64748B]">Indexed Vector Chunks</div>
          <div className="mt-2 font-mono text-[28px] font-semibold tracking-tight text-[#0F172A] tabular-nums">
            {stats.indexedChunks}
          </div>
          <div className="mt-1.5 text-[12px] text-[#64748B]">Accessible within current ACL scope</div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="text-[12.5px] font-medium text-[#64748B]">Recorded Queries</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-[28px] font-semibold tracking-tight text-[#0F172A] tabular-nums">
              {stats.totalQueries}
            </span>
            <span className="text-[13px] text-[#64748B] tabular-nums">{stats.avgLatencyMs} ms avg</span>
          </div>
          <div className="mt-1.5 text-[12px] text-[#64748B]">{stats.totalUsers} registered workspace users</div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="text-[12.5px] font-medium text-[#64748B]">Security Enforcement</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-[28px] font-semibold tracking-tight text-[#0F172A] tabular-nums">
              {stats.blockedAttempts}
            </span>
            <span className="text-[13px] text-[#64748B]">denied</span>
          </div>
          <div className="mt-1.5 text-[12px] text-[#64748B]">
            {stats.injectionAlerts} injection pattern(s) sanitized
          </div>
        </div>
      </div>

      {/* Main analytics row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 rounded-xl border border-[#E2E8F0] bg-white p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h3 className="font-display text-[16px] font-semibold text-[#0F172A]">
                7-Day Query Activity
              </h3>
              <p className="text-[12.5px] text-[#64748B] mt-0.5">
                Grounded RAG questions compared with direct semantic searches
              </p>
            </div>
            <div className="flex items-center gap-4 text-[12px] text-[#475569] shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#1D4ED8]" />
                RAG Q&amp;A
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#94A3B8]" />
                Search
              </span>
            </div>
          </div>

          <div className="flex-1 min-h-[240px]">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={activityTrend} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" vertical={false} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748B", fontSize: 12 }}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748B", fontSize: 12 }}
                />
                <Tooltip
                  cursor={{ fill: "#F8FAFC" }}
                  contentStyle={{
                    backgroundColor: "#FFFFFF",
                    borderColor: "#E2E8F0",
                    borderRadius: "8px",
                    fontSize: "12.5px",
                  }}
                />
                <Bar dataKey="rag" name="RAG Q&A" stackId="a" fill="#1D4ED8" radius={[0, 0, 0, 0]} maxBarSize={36} />
                <Bar dataKey="search" name="Search" stackId="a" fill="#94A3B8" radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Authorized Department Spaces */}
        <div className="lg:col-span-4 rounded-xl border border-[#E2E8F0] bg-white p-6 flex flex-col justify-between">
          <div>
            <h3 className="font-display text-[16px] font-semibold text-[#0F172A]">
              Authorized Knowledge Spaces
            </h3>
            <p className="text-[12.5px] text-[#64748B] mt-0.5 mb-5">
              Document distribution inside your role boundary
            </p>

            <div className="space-y-3.5">
              {departmentBreakdown.map((item) => {
                const pct = Math.round((item.count / Math.max(1, stats.authorizedDocuments)) * 100);
                return (
                  <div key={item.department} className="space-y-1.5">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="font-medium text-[#1E293B]">{item.department}</span>
                      <span className="font-mono text-[12px] text-[#64748B] tabular-nums">
                        {item.count} doc{item.count === 1 ? "" : "s"} · {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#F1F5F9] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#1D4ED8] transition-all duration-300"
                        style={{ width: `${Math.max(8, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-5 mt-6 border-t border-[#EEF2F6]">
            <div className="flex items-center justify-between text-[12.5px]">
              <span className="text-[#475569]">Latest Eval Benchmark</span>
              <button
                type="button"
                onClick={() => onNavigate("evaluation")}
                className="text-[#1D4ED8] font-medium hover:underline cursor-pointer"
              >
                {lastEvalReport ? "View Report" : "Run Suite"}
              </button>
            </div>
            {lastEvalReport ? (
              <div className="mt-1.5 text-[12px] text-[#64748B] tabular-nums">
                Recall@5 {lastEvalReport.avgRecallAtK} · MRR {lastEvalReport.mrr} ·{" "}
                <span className={lastEvalReport.zeroLeakageVerified ? "text-[#15803D] font-medium" : "text-[#B91C1C] font-medium"}>
                  {lastEvalReport.zeroLeakageVerified ? "0% leakage verified" : "Leakage detected"}
                </span>
              </div>
            ) : (
              <div className="mt-1 text-[12px] text-[#64748B]">
                Run the security &amp; retrieval suite to measure Precision@5, Recall@5, and MRR.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom tables row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-[#EEF2F6] flex items-center justify-between">
            <h3 className="font-display text-[15px] font-semibold text-[#0F172A]">
              Most Accessed Authorized Documents
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("documents")}
              className="text-[12.5px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Manage all
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#EEF2F6] text-[12px] font-medium text-[#64748B]">
                  <th className="py-2.5 px-6">Document</th>
                  <th className="py-2.5 px-3">Sensitivity</th>
                  <th className="py-2.5 px-6 text-right">Accesses</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6] text-[13px]">
                {topDocuments.map((doc) => (
                  <tr key={doc.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="py-3 px-6">
                      <div className="font-medium text-[#0F172A] truncate max-w-[260px]">{doc.title}</div>
                      <div className="text-[12px] text-[#64748B]">
                        {doc.department} · {doc.fileType.toUpperCase()} · {doc.chunkCount} chunks
                      </div>
                    </td>
                    <td className="py-3 px-3 text-[12.5px] text-[#475569]">{doc.sensitivity}</td>
                    <td className="py-3 px-6 text-right font-mono text-[13px] text-[#0F172A] tabular-nums">
                      {doc.accessCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-[#EEF2F6] flex items-center justify-between">
            <h3 className="font-display text-[15px] font-semibold text-[#0F172A]">
              Recent Access &amp; Audit Events
            </h3>
            {user.role === "admin" && (
              <button
                type="button"
                onClick={() => onNavigate("admin")}
                className="text-[12.5px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
              >
                Full log
              </button>
            )}
          </div>
          <div className="divide-y divide-[#EEF2F6]">
            {recentAudit.length === 0 ? (
              <div className="p-6 text-[13px] text-[#64748B]">No recent audit events yet.</div>
            ) : (
              recentAudit.map((entry) => {
                const statusColor =
                  entry.status === "DENIED"
                    ? "text-[#B91C1C]"
                    : entry.status === "FLAGGED"
                      ? "text-[#B45309]"
                      : "text-[#15803D]";
                return (
                  <div key={entry.id} className="px-6 py-3 flex items-start justify-between gap-4 hover:bg-[#F8FAFC] transition-colors">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#0F172A] truncate">
                        {entry.action.replace(/_/g, " ")} · {entry.resourceName || entry.resourceType}
                      </div>
                      <div className="text-[12px] text-[#64748B] truncate mt-0.5">
                        {entry.userName} ({entry.userRole}) — {entry.detail}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className={`text-[11.5px] font-mono font-medium ${statusColor}`}>{entry.status}</div>
                      <div className="text-[11px] font-mono text-[#94A3B8] tabular-nums mt-0.5">
                        {new Date(entry.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
