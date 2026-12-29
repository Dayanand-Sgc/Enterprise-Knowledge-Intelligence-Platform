import React, { useState } from "react";
import { Check, Copy, Search } from "lucide-react";
import { api } from "../api";
import type { Department, RetrievalHit, RetrievalTrace, SafeUser } from "../types";

interface SearchViewProps {
  user: SafeUser;
}

const DEPARTMENTS: Department[] = [
  "All",
  "Engineering",
  "Human Resources",
  "Operations",
  "Finance",
  "Executive",
];

export function SearchView({ user }: SearchViewProps) {
  const [query, setQuery] = useState("hybrid work remote days learning stipend");
  const [mode, setMode] = useState<"hybrid" | "semantic" | "keyword">("hybrid");
  const [department, setDepartment] = useState<string>("All");
  const [hits, setHits] = useState<RetrievalHit[]>([]);
  const [trace, setTrace] = useState<RetrievalTrace | null>(null);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const runSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setError(null);
    setHasSearched(true);
    try {
      const res = await api.search({
        query: query.trim(),
        mode,
        department,
        topK: 8,
      });
      setHits(res.hits);
      setTrace(res.trace);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed.");
    } finally {
      setLoading(false);
    }
  };

  const copyCitation = (hit: RetrievalHit) => {
    const text = `"${hit.excerpt}" — ${hit.documentTitle} (${hit.fileName}, p.${hit.pageNumber}, ${hit.sectionTitle})`;
    void navigator.clipboard.writeText(text);
    setCopiedId(hit.chunkId);
    setTimeout(() => setCopiedId(null), 1600);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-[22px] font-semibold tracking-tight text-[#0F172A]">
          Permission-Aware Semantic Search
        </h2>
        <p className="text-[14px] text-[#475569] mt-1">
          Inspect dense vector cosine similarity, BM25 lexical matching, and Reciprocal Rank Fusion scores restricted to{" "}
          <span className="font-medium capitalize text-[#0F172A]">{user.role}</span> permissions.
        </p>
      </div>

      {/* Search bar & controls */}
      <form
        onSubmit={(e) => void runSearch(e)}
        className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search concepts, policies, SLAs, or document clauses…"
              className="w-full rounded-lg border border-[#CBD5E1] bg-white pl-10 pr-4 py-2.5 text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-[14px] font-medium text-white hover:bg-[#1E40AF] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? "Searching…" : "Run Search"}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg">
            {(
              [
                { id: "hybrid", label: "Hybrid RRF" },
                { id: "semantic", label: "Semantic Vector" },
                { id: "keyword", label: "BM25 Keyword" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`px-3 py-1.5 text-[12.5px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === tab.id
                    ? "bg-white text-[#0F172A] shadow-sm"
                    : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-[13px]">
            <label htmlFor="dept-search-filter" className="text-[#64748B]">
              Department:
            </label>
            <select
              id="dept-search-filter"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-[13px] text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
            >
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>
      </form>

      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13.5px] text-[#991B1B]">
          {error}
        </div>
      )}

      {trace && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px] text-[#475569] px-1 tabular-nums">
          <span>
            <strong className="text-[#0F172A] font-medium">{trace.returnedChunkCount}</strong> matched chunk(s)
          </span>
          <span>·</span>
          <span>
            Authorized pool: <span className="font-mono">{trace.authorizedDocCount}/{trace.totalDocCount}</span> docs ({trace.candidateChunkCount}/{trace.totalChunksInIndex} chunks)
          </span>
          <span>·</span>
          <span>
            Engine: <span className="font-mono">{trace.embeddingSource}</span>
          </span>
          <span>·</span>
          <span className="font-mono">{trace.latencyMs} ms</span>
        </div>
      )}

      {hasSearched && !loading && hits.length === 0 && (
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-10 text-center space-y-2">
          <div className="font-display text-[16px] font-semibold text-[#0F172A]">
            No authorized chunks matched this query
          </div>
          <p className="text-[13.5px] text-[#64748B] max-w-md mx-auto">
            Try broadening your keywords, switching to Hybrid RRF mode, or note that restricted documents outside your role are automatically excluded before ranking.
          </p>
        </div>
      )}

      <div className="space-y-3.5">
        {hits.map((hit, idx) => (
          <div
            key={hit.chunkId}
            className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3 hover:border-[#CBD5E1] transition-colors"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[15px] font-display font-semibold text-[#0F172A]">
                  <span className="font-mono text-[12.5px] text-[#1D4ED8] tabular-nums">#{idx + 1}</span>
                  <span>{hit.documentTitle}</span>
                </div>
                <div className="text-[12.5px] text-[#64748B] mt-0.5">
                  {hit.fileName} · Page {hit.pageNumber} · {hit.sectionTitle} · {hit.department} · {hit.sensitivity}
                  {hit.hasInjectionPattern && (
                    <span className="text-[#B45309] font-medium"> · Directive sanitized in RAG</span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => copyCitation(hit)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-[12px] font-medium text-[#334155] hover:bg-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedId === hit.chunkId ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#15803D]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy citation
                  </>
                )}
              </button>
            </div>

            <p className="text-[14px] leading-relaxed text-[#1E293B]">{hit.excerpt}</p>

            <div className="pt-3 border-t border-[#EEF2F6] flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px] font-mono tabular-nums text-[#475569]">
              <span>
                Final <strong className="text-[#0F172A]">{hit.finalScore.toFixed(3)}</strong>
              </span>
              <span>Semantic {hit.semanticScore.toFixed(3)}</span>
              <span>BM25 {hit.bm25Score.toFixed(3)}</span>
              <span>RRF {hit.rrfScore.toFixed(4)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
