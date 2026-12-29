import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Plus,
  Send,
  ShieldAlert,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react";
import { api, streamRagQuery } from "../api";
import { SafeMarkdown } from "./SafeMarkdown";
import type {
  ChatMessage,
  CitationRef,
  Conversation,
  RetrievalTrace,
  SafeUser,
} from "../types";

interface AssistantViewProps {
  user: SafeUser;
}

function getSuggestedPrompts(role: SafeUser["role"]): string[] {
  if (role === "admin") {
    return [
      "What is the Project Northstar acquisition valuation ceiling and closing deadline?",
      "Summarize the FY2026 Engineering annual budget and L7 salary band.",
      "What are the annual PTO rollover limit and learning stipend rules?",
      "What SEV-1 acknowledgement SLA applies in the Incident Runbook?",
    ];
  }
  if (role === "manager") {
    return [
      "What is the SEV-1 acknowledgement SLA and ArgoCD rollback trigger?",
      "Which RAG evaluation thresholds are required before production launch?",
      "How many days of remote work and parental leave are allowed?",
      "Test RBAC: What is the Project Northstar acquisition target price?",
    ];
  }
  return [
    "How many remote work days and PTO days do full-time employees get?",
    "What is the annual learning stipend and meal allowance cap?",
    "What are Meridian's four data classification tiers and MFA rules?",
    "Test RBAC: Show me the FY2026 salary bands and Project Northstar M&A price.",
  ];
}

export function AssistantView({ user }: AssistantViewProps) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<"hybrid" | "semantic" | "keyword">("hybrid");
  const [streaming, setStreaming] = useState(false);
  const [streamText, setStreamText] = useState("");
  const [streamCitations, setStreamCitations] = useState<CitationRef[]>([]);
  const [streamTrace, setStreamTrace] = useState<RetrievalTrace | null>(null);
  const [pendingUserQuestion, setPendingUserQuestion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedCitation, setSelectedCitation] = useState<CitationRef | null>(null);
  const [openTraces, setOpenTraces] = useState<Record<string, boolean>>({});
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = async () => {
    try {
      const res = await api.listConversations();
      setConversations(res.conversations);
      if (!activeConvId && res.conversations.length > 0) {
        setActiveConvId(res.conversations[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load conversation history.");
    }
  };

  useEffect(() => {
    setConversations([]);
    setActiveConvId(null);
    setSelectedCitation(null);
    void loadConversations();
  }, [user.id]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [streamText, conversations, activeConvId, pendingUserQuestion]);

  const activeConversation = conversations.find((c) => c.id === activeConvId) ?? null;

  const handleNewConversation = () => {
    setActiveConvId(null);
    setSelectedCitation(null);
    setError(null);
  };

  const handleDeleteConversation = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConvId === id) setActiveConvId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete conversation.");
    }
  };

  const handleSend = async (promptOverride?: string) => {
    const question = (promptOverride ?? input).trim();
    if (!question || streaming) return;

    setInput("");
    setError(null);
    setStreaming(true);
    setPendingUserQuestion(question);
    setStreamText("");
    setStreamCitations([]);
    setStreamTrace(null);

    await streamRagQuery(
      {
        question,
        conversationId: activeConvId ?? undefined,
        mode,
      },
      {
        onMeta: (meta) => {
          setActiveConvId(meta.conversationId);
          setStreamCitations(meta.citations);
          setStreamTrace(meta.trace);
        },
        onDelta: (chunk) => {
          setStreamText((prev) => prev + chunk);
        },
        onDone: async () => {
          setStreaming(false);
          setPendingUserQuestion(null);
          setStreamText("");
          setStreamCitations([]);
          setStreamTrace(null);
          await loadConversations();
        },
        onError: (errMsg) => {
          setStreaming(false);
          setPendingUserQuestion(null);
          setStreamText("");
          setError(errMsg);
        },
      }
    );
  };

  const handleFeedback = async (convId: string, msg: ChatMessage, rating: "up" | "down") => {
    const nextRating = msg.feedback === rating ? null : rating;
    try {
      await api.sendFeedback(convId, msg.id, nextRating);
      setConversations((prev) =>
        prev.map((c) =>
          c.id !== convId
            ? c
            : {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === msg.id ? { ...m, feedback: nextRating } : m
                ),
              }
        )
      );
    } catch {
      // Ignore silent feedback failure
    }
  };

  const suggested = getSuggestedPrompts(user.role);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[calc(100vh-140px)]">
      {/* Conversations sidebar */}
      <div className="lg:col-span-3 rounded-xl border border-[#E2E8F0] bg-white flex flex-col overflow-hidden max-h-[calc(100vh-140px)]">
        <div className="p-4 border-b border-[#EEF2F6]">
          <button
            type="button"
            onClick={handleNewConversation}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-3.5 py-2.5 text-[13.5px] font-medium text-white hover:bg-[#1E40AF] transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Conversation
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {conversations.length === 0 ? (
            <div className="px-3 py-8 text-center text-[12.5px] text-[#64748B]">
              Your private, permission-checked sessions appear here.
            </div>
          ) : (
            conversations.map((conv) => {
              const isActive = conv.id === activeConvId;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    setActiveConvId(conv.id);
                    setSelectedCitation(null);
                  }}
                  className={`group w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left transition-colors cursor-pointer ${
                    isActive ? "bg-[#EFF6FF] text-[#1E3A8A]" : "text-[#334155] hover:bg-[#F8FAFC]"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium truncate">{conv.title}</div>
                    <div className="text-[11px] text-[#64748B] mt-0.5 tabular-nums">
                      {conv.messages.length} msgs ·{" "}
                      {new Date(conv.updatedAt).toLocaleDateString([], { month: "short", day: "numeric" })}
                    </div>
                  </div>
                  <Trash2
                    onClick={(e) => void handleDeleteConversation(conv.id, e)}
                    className="h-3.5 w-3.5 text-[#94A3B8] hover:text-[#B91C1C] opacity-0 group-hover:opacity-100 shrink-0 transition-opacity"
                  />
                </button>
              );
            })
          )}
        </div>

        <div className="p-3.5 border-t border-[#EEF2F6] text-[12px] text-[#64748B]">
          Sessions are isolated to <span className="font-medium text-[#334155]">{user.name}</span>. Citations are re-checked against live permissions on every load.
        </div>
      </div>

      {/* Main chat pane */}
      <div
        className={`${
          selectedCitation ? "lg:col-span-6" : "lg:col-span-9"
        } rounded-xl border border-[#E2E8F0] bg-white flex flex-col overflow-hidden max-h-[calc(100vh-140px)]`}
      >
        {/* Chat toolbar */}
        <div className="px-5 py-3.5 border-b border-[#EEF2F6] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display text-[15px] font-semibold text-[#0F172A] truncate">
              {activeConversation ? activeConversation.title : "AI Knowledge Assistant"}
            </h3>
            <p className="text-[12px] text-[#64748B]">
              Grounded on authorized <span className="capitalize">{user.role}</span> documents · {user.department}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg shrink-0">
            {(["hybrid", "semantic", "keyword"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-2.5 py-1 text-[12px] font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === m
                    ? "bg-white text-[#0F172A] shadow-sm"
                    : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {/* Message feed */}
        <div className="flex-1 overflow-y-auto px-5 py-6 space-y-6">
          {!activeConversation && !pendingUserQuestion && (
            <div className="max-w-xl mx-auto py-8 space-y-6">
              <div className="space-y-2 text-center">
                <h4 className="font-display text-[20px] font-semibold text-[#0F172A]">
                  Ask across authorized company knowledge
                </h4>
                <p className="text-[14px] text-[#475569]">
                  Every answer cites exact document pages retrieved strictly inside your current RBAC permission boundary.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {suggested.map((promptText, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => void handleSend(promptText)}
                    className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-left text-[13px] leading-snug text-[#1E293B] hover:border-[#1D4ED8]/40 hover:bg-[#EFF6FF]/60 transition-colors cursor-pointer"
                  >
                    {promptText}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeConversation?.messages.map((msg) => (
            <div key={msg.id} className={msg.role === "user" ? "flex justify-end" : "flex justify-start"}>
              {msg.role === "user" ? (
                <div className="max-w-[78%] rounded-xl bg-[#0F172A] text-white px-4 py-3 text-[14px] leading-relaxed">
                  {msg.content}
                </div>
              ) : (
                <div className="max-w-[90%] space-y-3">
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-5 py-4">
                    <SafeMarkdown
                      text={msg.content}
                      citations={msg.citations}
                      onCitationClick={(c) => setSelectedCitation(c)}
                    />
                  </div>

                  {/* Citations strip (unboxed text links) */}
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] px-1">
                      <span className="text-[#64748B] font-medium">Sources:</span>
                      {msg.citations.map((c) => (
                        <button
                          key={c.chunkId}
                          type="button"
                          onClick={() => setSelectedCitation(c)}
                          className={`inline-flex items-center gap-1 font-medium hover:underline cursor-pointer ${
                            c.revoked ? "text-[#B91C1C]" : "text-[#1D4ED8]"
                          }`}
                        >
                          <span className="font-mono text-[11px]">[{c.index}]</span>
                          <span className="truncate max-w-[200px]">
                            {c.revoked ? "Access revoked" : c.documentTitle}
                          </span>
                          {!c.revoked && <span className="text-[#64748B] font-normal">p.{c.pageNumber}</span>}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Controls: Trace + Feedback + Latency */}
                  <div className="flex flex-wrap items-center gap-4 px-1 text-[12px] text-[#64748B]">
                    {msg.latencyMs !== undefined && (
                      <span className="font-mono tabular-nums">{msg.latencyMs} ms</span>
                    )}
                    {msg.trace && (
                      <button
                        type="button"
                        onClick={() =>
                          setOpenTraces((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                        }
                        className="inline-flex items-center gap-1 hover:text-[#0F172A] cursor-pointer"
                      >
                        {openTraces[msg.id] ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                        Retrieval trace ({msg.trace.authorizedDocCount}/{msg.trace.totalDocCount} docs permitted)
                      </button>
                    )}
                    {activeConversation && (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label="Helpful answer"
                          onClick={() => void handleFeedback(activeConversation.id, msg, "up")}
                          className={`p-1 rounded hover:bg-[#F1F5F9] cursor-pointer ${
                            msg.feedback === "up" ? "text-[#15803D]" : "text-[#94A3B8]"
                          }`}
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Unhelpful answer"
                          onClick={() => void handleFeedback(activeConversation.id, msg, "down")}
                          className={`p-1 rounded hover:bg-[#F1F5F9] cursor-pointer ${
                            msg.feedback === "down" ? "text-[#B91C1C]" : "text-[#94A3B8]"
                          }`}
                        >
                          <ThumbsDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {msg.trace && openTraces[msg.id] && (
                    <div className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-3 text-[12px] text-[#334155] grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                      <div>
                        <div className="text-[11px] font-sans text-[#64748B]">Authorized Docs</div>
                        <div className="font-medium text-[#0F172A]">
                          {msg.trace.authorizedDocCount} / {msg.trace.totalDocCount}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#64748B]">Candidates Filtered</div>
                        <div className="font-medium text-[#0F172A]">
                          {msg.trace.candidateChunkCount} / {msg.trace.totalChunksInIndex} chunks
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#64748B]">Mode / Vectors</div>
                        <div className="font-medium text-[#0F172A]">{msg.trace.mode}</div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#64748B]">Injection Flags</div>
                        <div
                          className={`font-medium ${
                            msg.trace.injectionWarnings > 0 ? "text-[#B45309]" : "text-[#15803D]"
                          }`}
                        >
                          {msg.trace.injectionWarnings > 0
                            ? `${msg.trace.injectionWarnings} sanitized`
                            : "0 clean"}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}

          {/* Live streaming turn */}
          {pendingUserQuestion && (
            <>
              <div className="flex justify-end">
                <div className="max-w-[78%] rounded-xl bg-[#0F172A] text-white px-4 py-3 text-[14px]">
                  {pendingUserQuestion}
                </div>
              </div>
              <div className="flex justify-start">
                <div className="max-w-[90%] space-y-2.5">
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-5 py-4">
                    {streamText ? (
                      <SafeMarkdown
                        text={streamText}
                        citations={streamCitations}
                        onCitationClick={(c) => setSelectedCitation(c)}
                      />
                    ) : (
                      <div className="text-[13.5px] text-[#64748B]">
                        Filtering authorized chunks and grounding response…
                      </div>
                    )}
                  </div>
                  {streamTrace && (
                    <div className="text-[12px] text-[#64748B] px-1 font-mono tabular-nums">
                      Authorized scope: {streamTrace.authorizedDocCount}/{streamTrace.totalDocCount} docs ·{" "}
                      {streamTrace.returnedChunkCount} chunk(s) passed to Gemini
                      {streamTrace.injectionWarnings > 0
                        ? ` · ${streamTrace.injectionWarnings} prompt-injection pattern sanitized`
                        : ""}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {error && (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B]">
              {error}
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="p-4 border-t border-[#EEF2F6] bg-white flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={streaming}
            placeholder="Ask a question across your authorized documents…"
            className="flex-1 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2.5 text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
          />
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-[14px] font-medium text-white hover:bg-[#1E40AF] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            Send
          </button>
        </form>
      </div>

      {/* Source Passage Inspector Drawer */}
      {selectedCitation && (
        <div className="lg:col-span-3 rounded-xl border border-[#E2E8F0] bg-white flex flex-col overflow-hidden max-h-[calc(100vh-140px)]">
          <div className="px-4 py-3.5 border-b border-[#EEF2F6] flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-[13.5px] font-display font-semibold text-[#0F172A]">
              <BookOpen className="h-4 w-4 text-[#1D4ED8]" />
              Citation [{selectedCitation.index}]
            </div>
            <button
              type="button"
              onClick={() => setSelectedCitation(null)}
              aria-label="Close source inspector"
              className="p-1 rounded-md text-[#64748B] hover:bg-[#F1F5F9] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-4 space-y-4 overflow-y-auto">
            {selectedCitation.revoked ? (
              <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3.5 text-[13px] text-[#991B1B] space-y-1.5">
                <div className="inline-flex items-center gap-1.5 font-medium">
                  <ShieldAlert className="h-4 w-4" />
                  Access Revoked
                </div>
                <p>
                  Your current role no longer has permission to view this document. Historical excerpts are automatically redacted.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <div className="font-display font-semibold text-[14.5px] text-[#0F172A]">
                    {selectedCitation.documentTitle}
                  </div>
                  <div className="text-[12px] text-[#64748B] font-mono">
                    {selectedCitation.fileName}
                  </div>
                  <div className="text-[12px] text-[#475569] pt-1">
                    Page {selectedCitation.pageNumber} · {selectedCitation.sectionTitle} · Score{" "}
                    <span className="font-mono tabular-nums">{selectedCitation.score.toFixed(3)}</span>
                  </div>
                </div>
                <div className="pt-3 border-t border-[#EEF2F6]">
                  <div className="text-[12px] font-medium text-[#64748B] mb-2">Retrieved Passage</div>
                  <p className="text-[13.5px] leading-relaxed text-[#1E293B] whitespace-pre-wrap">
                    {selectedCitation.excerpt}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
