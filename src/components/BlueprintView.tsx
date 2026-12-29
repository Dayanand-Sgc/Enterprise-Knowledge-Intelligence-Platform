import React, { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { api } from "../api";
import type { BlueprintData } from "../types";

export function BlueprintView() {
  const [data, setData] = useState<BlueprintData | null>(null);
  const [tab, setTab] = useState<"architecture" | "stack" | "schema" | "folders" | "api" | "setup">("architecture");
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    api
      .getBlueprint()
      .then((res) => setData(res))
      .catch(() => setData(null));
  }, []);

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1600);
  };

  if (!data) {
    return <div className="p-8 text-[14px] text-[#64748B]">Loading architecture blueprint…</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-[22px] font-semibold tracking-tight text-[#0F172A]">
          {data.title}
        </h2>
        <p className="text-[14px] text-[#475569] mt-1">{data.subtitle}</p>
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EEF2F6] rounded-lg w-fit">
        {(
          [
            { id: "architecture", label: "RAG Pipeline" },
            { id: "stack", label: "Tech Stack" },
            { id: "schema", label: "Database ER" },
            { id: "folders", label: "Folder Structure" },
            { id: "api", label: "REST API" },
            { id: "setup", label: "Windows Setup" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 text-[12.5px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === t.id ? "bg-white text-[#0F172A] shadow-sm" : "text-[#475569] hover:text-[#0F172A]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "architecture" && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-5">
            <h3 className="font-display text-[16px] font-semibold text-[#0F172A]">
              Permission-Aware 12-Step RAG Pipeline
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { step: "01–03", title: "Ingest & Extract", desc: "Upload PDF/DOCX/CSV/TXT, validate type & size, extract text preserving page & section headers." },
                { step: "04–05", title: "Chunk & Embed", desc: "Split into overlapping chunks (720 chars / 140 overlap), detect directive patterns, store dense vectors." },
                { step: "06–08", title: "Pre-LLM ACL Filter", desc: "Compute authorizedDocIds from JWT role & dept BEFORE vector cosine similarity or BM25 scoring." },
                { step: "09–12", title: "Grounded Gemini RAG", desc: "Wrap sanitized chunks in XML delimiters, stream Gemini answer with [1] citations or standard refusal." },
              ].map((stage) => (
                <div key={stage.step} className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-1.5">
                  <div className="font-mono text-[12px] font-semibold text-[#1D4ED8]">{stage.step}</div>
                  <div className="font-display font-semibold text-[14.5px] text-[#0F172A]">{stage.title}</div>
                  <p className="text-[12.5px] leading-relaxed text-[#475569]">{stage.desc}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
            <h3 className="font-display text-[16px] font-semibold text-[#0F172A]">
              14-Phase Implementation Roadmap
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.roadmap.map((r) => (
                <div key={r.phase} className="border-t border-[#E2E8F0] pt-3 space-y-1">
                  <div className="font-mono text-[11.5px] text-[#64748B]">{r.phase}</div>
                  <div className="font-display font-semibold text-[14px] text-[#0F172A]">{r.title}</div>
                  <p className="text-[12.5px] text-[#475569]">{r.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "stack" && (
        <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-medium text-[#64748B]">
                  <th className="py-3 px-5">Layer</th>
                  <th className="py-3 px-4">Live Workspace Runtime</th>
                  <th className="py-3 px-4">Python / FastAPI Blueprint</th>
                  <th className="py-3 px-5">Engineering Rationale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6] text-[13px]">
                {data.techStack.map((row) => (
                  <tr key={row.layer}>
                    <td className="py-3.5 px-5 font-semibold text-[#0F172A] whitespace-nowrap">{row.layer}</td>
                    <td className="py-3.5 px-4 text-[#1E293B]">{row.liveRuntime}</td>
                    <td className="py-3.5 px-4 text-[#1D4ED8]">{row.pythonEquivalent}</td>
                    <td className="py-3.5 px-5 text-[#475569]">{row.rationale}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "schema" && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.erTables.map((tbl) => (
            <div key={tbl.name} className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3">
              <div className="border-b border-[#EEF2F6] pb-2.5">
                <div className="font-mono text-[14px] font-semibold text-[#0F172A]">{tbl.name}</div>
                <div className="text-[11.5px] font-mono text-[#1D4ED8] mt-0.5">PK: {tbl.pk}</div>
              </div>
              <ul className="space-y-1.5 text-[12.5px] font-mono text-[#334155]">
                {tbl.columns.map((col) => (
                  <li key={col}>{col}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {tab === "folders" && (
        <div className="rounded-xl border border-[#E2E8F0] bg-[#0F172A] text-slate-100 overflow-hidden">
          <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between">
            <span className="text-[12.5px] font-medium text-slate-300">
              Recommended Python / FastAPI / Streamlit Repository Layout
            </span>
            <button
              type="button"
              onClick={() => copyText("folders", data.folderStructure)}
              className="inline-flex items-center gap-1.5 text-[12px] text-slate-200 hover:text-white cursor-pointer"
            >
              {copied === "folders" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied === "folders" ? "Copied" : "Copy tree"}
            </button>
          </div>
          <pre className="p-5 overflow-x-auto font-mono text-[12.5px] leading-relaxed">
            {data.folderStructure}
          </pre>
        </div>
      )}

      {tab === "api" && (
        <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-medium text-[#64748B]">
                  <th className="py-3 px-5">Method</th>
                  <th className="py-3 px-4">Endpoint</th>
                  <th className="py-3 px-4">Auth Scope</th>
                  <th className="py-3 px-5">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6] text-[13px]">
                {data.apiDocs.map((ep) => (
                  <tr key={`${ep.method}-${ep.path}`}>
                    <td className="py-3 px-5 font-mono text-[12px] font-semibold text-[#1D4ED8] whitespace-nowrap">
                      {ep.method}
                    </td>
                    <td className="py-3 px-4 font-mono text-[12.5px] text-[#0F172A] whitespace-nowrap">
                      {ep.path}
                    </td>
                    <td className="py-3 px-4 text-[#475569] whitespace-nowrap">{ep.auth}</td>
                    <td className="py-3 px-5 text-[#334155]">{ep.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "setup" && (
        <div className="rounded-xl border border-[#E2E8F0] bg-[#0F172A] text-slate-100 overflow-hidden">
          <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between">
            <span className="text-[12.5px] font-medium text-slate-300">
              Windows PowerShell Setup Commands (FastAPI + Streamlit + ChromaDB)
            </span>
            <button
              type="button"
              onClick={() => copyText("setup", data.windowsCommands)}
              className="inline-flex items-center gap-1.5 text-[12px] text-slate-200 hover:text-white cursor-pointer"
            >
              {copied === "setup" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied === "setup" ? "Copied" : "Copy commands"}
            </button>
          </div>
          <pre className="p-5 overflow-x-auto font-mono text-[12.5px] leading-relaxed">
            {data.windowsCommands}
          </pre>
        </div>
      )}
    </div>
  );
}
