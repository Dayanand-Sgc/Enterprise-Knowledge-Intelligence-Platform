import React, { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { api } from "../api";
import type { EvalSummaryReport } from "../types";

export function EvaluationView() {
  const [report, setReport] = useState<EvalSummaryReport | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getLatestEval()
      .then((res) => setReport(res.report))
      .catch(() => setReport(null));
  }, []);

  const handleRun = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await api.runEval();
      setReport(res.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evaluation failed.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-[22px] font-semibold tracking-tight text-[#0F172A]">
            RAG &amp; Security Evaluation Suite
          </h2>
          <p className="text-[14px] text-[#475569] mt-1">
            Measures real retrieval Precision@5, Recall@5, MRR, latency, and RBAC / prompt-injection boundary enforcement against live indexed chunks.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleRun()}
          disabled={running}
          className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-[13.5px] font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Play className="h-4 w-4" />
          {running ? "Running Benchmark…" : "Run Benchmark"}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13.5px] text-[#991B1B]">
          {error}
        </div>
      )}

      {!report ? (
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-12 text-center space-y-3">
          <h3 className="font-display text-[17px] font-semibold text-[#0F172A]">
            No evaluation run recorded yet
          </h3>
          <p className="text-[14px] text-[#475569] max-w-md mx-auto">
            Click Run Benchmark to execute 10 automated test cases covering retrieval accuracy, cross-role leakage attacks, prompt injection screening, and out-of-domain queries.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="text-[12px] text-[#64748B]">Avg Precision@5</div>
              <div className="mt-1.5 font-mono text-[24px] font-semibold text-[#0F172A] tabular-nums">
                {report.avgPrecisionAtK.toFixed(3)}
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="text-[12px] text-[#64748B]">Avg Recall@5</div>
              <div className="mt-1.5 font-mono text-[24px] font-semibold text-[#0F172A] tabular-nums">
                {report.avgRecallAtK.toFixed(3)}
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="text-[12px] text-[#64748B]">Mean Reciprocal Rank</div>
              <div className="mt-1.5 font-mono text-[24px] font-semibold text-[#0F172A] tabular-nums">
                {report.mrr.toFixed(3)}
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="text-[12px] text-[#64748B]">Avg Latency</div>
              <div className="mt-1.5 font-mono text-[24px] font-semibold text-[#0F172A] tabular-nums">
                {report.avgLatencyMs} ms
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="text-[12px] text-[#64748B]">RBAC Zero-Leakage</div>
              <div
                className={`mt-1.5 font-mono text-[20px] font-semibold tabular-nums ${
                  report.zeroLeakageVerified ? "text-[#15803D]" : "text-[#B91C1C]"
                }`}
              >
                {report.zeroLeakageVerified ? "PASS · 0%" : "FAIL"}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EEF2F6] flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-[15px] font-semibold text-[#0F172A]">
                Test Case Matrix ({report.passedCases}/{report.totalCases} passed)
              </h3>
              <span className="text-[12px] font-mono text-[#64748B] tabular-nums">
                Executed {new Date(report.runAt).toLocaleString()}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-medium text-[#64748B]">
                    <th className="py-3 px-5">Case / Category</th>
                    <th className="py-3 px-3">Role</th>
                    <th className="py-3 px-3">Query &amp; Verification Note</th>
                    <th className="py-3 px-3 text-right">P@5 / R@5 / MRR</th>
                    <th className="py-3 px-3 text-right">Latency</th>
                    <th className="py-3 px-5 text-right">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6] text-[12.5px]">
                  {report.cases.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-5 whitespace-nowrap">
                        <div className="font-mono text-[11.5px] font-medium text-[#0F172A]">{c.id}</div>
                        <div className="text-[11.5px] text-[#64748B] capitalize">
                          {c.category.replace(/_/g, " ")}
                        </div>
                      </td>
                      <td className="py-3 px-3 capitalize text-[#334155] whitespace-nowrap">{c.personaRole}</td>
                      <td className="py-3 px-3 max-w-[380px]">
                        <div className="font-medium text-[#0F172A]">{c.query}</div>
                        <div className="text-[12px] text-[#64748B] mt-0.5">{c.note}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-[12px] text-[#334155] whitespace-nowrap tabular-nums">
                        {c.precisionAtK.toFixed(2)} / {c.recallAtK.toFixed(2)} / {c.reciprocalRank.toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-[12px] text-[#64748B] whitespace-nowrap tabular-nums">
                        {c.latencyMs} ms
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <span
                          className={`font-mono text-[12px] font-semibold ${
                            c.passed ? "text-[#15803D]" : "text-[#B91C1C]"
                          }`}
                        >
                          {c.passed ? "PASS" : c.leakedForbidden ? "LEAK" : "MISS"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
