import type {
  AuditLogEntry,
  BlueprintData,
  ChatMessage,
  CitationRef,
  Conversation,
  DashboardOverview,
  Department,
  DocumentChunkView,
  EnterpriseDocument,
  EvalSummaryReport,
  RetrievalHit,
  RetrievalTrace,
  SafeUser,
  SensitivityLevel,
  UserRole,
} from "./types";

// Keep auth token strictly in JS memory (never localStorage or sessionStorage).
let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (memoryToken) {
    headers.set("Authorization", `Bearer ${memoryToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, { ...options, headers });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }
  if (!res.ok) {
    const errMsg =
      data && typeof data === "object" && "error" in data && typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : `Request failed with status ${res.status}`;
    throw new Error(errMsg);
  }
  return data as T;
}

export const api = {
  getPersonas: () => apiRequest<{ personas: SafeUser[] }>("/api/auth/personas"),
  demoLogin: (personaId: string) =>
    apiRequest<{ token: string; user: SafeUser }>("/api/auth/demo-login", {
      method: "POST",
      body: JSON.stringify({ personaId }),
    }),
  login: (email: string, password: string) =>
    apiRequest<{ token: string; user: SafeUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  register: (payload: { name: string; email: string; password: string; department: Department }) =>
    apiRequest<{ token: string; user: SafeUser }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getMe: () => apiRequest<{ user: SafeUser }>("/api/auth/me"),

  getDashboard: () => apiRequest<DashboardOverview>("/api/dashboard/overview"),

  listDocuments: (q = "", department = "All") =>
    apiRequest<{ documents: EnterpriseDocument[]; hiddenCount: number }>(
      `/api/documents?q=${encodeURIComponent(q)}&department=${encodeURIComponent(department)}`
    ),
  getDocumentChunks: (id: string) =>
    apiRequest<{ document: EnterpriseDocument; chunks: DocumentChunkView[] }>(
      `/api/documents/${encodeURIComponent(id)}/chunks`
    ),
  uploadDocument: (formData: FormData) =>
    apiRequest<{ document: EnterpriseDocument }>("/api/documents/upload", {
      method: "POST",
      body: formData,
    }),
  updatePermissions: (
    id: string,
    payload: {
      allowedRoles: UserRole[];
      allowedDepartments: Department[];
      allowedUserIds?: string[];
      sensitivity?: SensitivityLevel;
    }
  ) =>
    apiRequest<{ document: EnterpriseDocument }>(
      `/api/documents/${encodeURIComponent(id)}/permissions`,
      { method: "PATCH", body: JSON.stringify(payload) }
    ),
  deleteDocument: (id: string) =>
    apiRequest<{ deletedId: string; removedChunks: number }>(
      `/api/documents/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    ),
  summarizeDocument: (id: string) =>
    apiRequest<{ documentId: string; title: string; summary: string }>(
      `/api/documents/${encodeURIComponent(id)}/summarize`,
      { method: "POST" }
    ),
  compareDocuments: (docAId: string, docBId: string) =>
    apiRequest<{ comparison: string; docATitle: string; docBTitle: string }>(
      "/api/documents/compare",
      { method: "POST", body: JSON.stringify({ docAId, docBId }) }
    ),

  search: (payload: {
    query: string;
    mode: "hybrid" | "semantic" | "keyword";
    department?: string;
    topK?: number;
  }) =>
    apiRequest<{ hits: RetrievalHit[]; trace: RetrievalTrace }>("/api/search", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listConversations: () => apiRequest<{ conversations: Conversation[] }>("/api/conversations"),
  createConversation: (title?: string) =>
    apiRequest<{ conversation: Conversation }>("/api/conversations", {
      method: "POST",
      body: JSON.stringify({ title }),
    }),
  deleteConversation: (id: string) =>
    apiRequest<{ deletedId: string }>(`/api/conversations/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  sendFeedback: (convId: string, msgId: string, rating: "up" | "down" | null) =>
    apiRequest<{ ok: boolean; feedback: "up" | "down" | null }>(
      `/api/conversations/${encodeURIComponent(convId)}/messages/${encodeURIComponent(msgId)}/feedback`,
      { method: "POST", body: JSON.stringify({ rating }) }
    ),

  getAdminUsers: () => apiRequest<{ users: SafeUser[] }>("/api/admin/users"),
  updateUserRole: (id: string, role: UserRole, department?: Department) =>
    apiRequest<{ user: SafeUser }>(`/api/admin/users/${encodeURIComponent(id)}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role, department }),
    }),
  getAuditLogs: (status = "ALL") =>
    apiRequest<{ logs: AuditLogEntry[] }>(`/api/admin/audit-logs?status=${encodeURIComponent(status)}`),
  getPermissionMatrix: () =>
    apiRequest<{ documents: EnterpriseDocument[]; users: SafeUser[] }>("/api/admin/permission-matrix"),

  getLatestEval: () => apiRequest<{ report: EvalSummaryReport | null }>("/api/eval/latest"),
  runEval: () => apiRequest<{ report: EvalSummaryReport }>("/api/eval/run", { method: "POST" }),

  getBlueprint: () => apiRequest<BlueprintData>("/api/blueprint"),
};

export interface RagStreamCallbacks {
  onMeta: (payload: {
    conversationId: string;
    userMessageId: string;
    trace: RetrievalTrace;
    citations: CitationRef[];
  }) => void;
  onDelta: (text: string) => void;
  onDone: (payload: {
    conversationId: string;
    conversationTitle: string;
    message: ChatMessage;
  }) => void;
  onError: (error: string) => void;
}

export async function streamRagQuery(
  payload: {
    question: string;
    conversationId?: string;
    mode: "hybrid" | "semantic" | "keyword";
  },
  callbacks: RagStreamCallbacks
): Promise<void> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }

  const res = await fetch("/api/rag/stream", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  if (!res.ok || !res.body) {
    const errText = await res.text();
    let msg = `Stream failed (${res.status})`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.error) msg = parsed.error;
    } catch {
      if (errText) msg = errText;
    }
    callbacks.onError(msg);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() ?? "";

    for (const rawBlock of chunks) {
      const lines = rawBlock.split("\n");
      let eventType = "message";
      let dataStr = "";
      for (const line of lines) {
        if (line.startsWith("event:")) {
          eventType = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataStr += line.slice(5).trim();
        }
      }
      if (!dataStr) continue;
      try {
        const parsed = JSON.parse(dataStr);
        if (eventType === "meta") callbacks.onMeta(parsed);
        else if (eventType === "delta" && typeof parsed?.text === "string") callbacks.onDelta(parsed.text);
        else if (eventType === "done") callbacks.onDone(parsed);
        else if (eventType === "error") callbacks.onError(parsed?.error || "Streaming error.");
      } catch {
        // Ignore partial chunk JSON
      }
    }
  }
}
