export type UserRole = "admin" | "manager" | "employee";

export type Department =
  | "All"
  | "Executive"
  | "Engineering"
  | "Human Resources"
  | "Finance"
  | "Operations";

export type SensitivityLevel = "Public" | "Internal" | "Confidential" | "Restricted";

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  title: string;
  role: UserRole;
  department: Department;
  avatarUrl: string;
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
  isDemo: boolean;
}

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  title: string;
  role: UserRole;
  department: Department;
  avatarUrl: string;
  createdAt: string;
  isDemo: boolean;
}

export interface DocumentPermissions {
  allowedRoles: UserRole[];
  allowedDepartments: Department[];
  allowedUserIds: string[];
}

export interface EnterpriseDocument {
  id: string;
  title: string;
  fileName: string;
  fileType: "pdf" | "docx" | "txt" | "csv" | "md" | "json";
  fileSizeBytes: number;
  department: Department;
  sensitivity: SensitivityLevel;
  version: string;
  description: string;
  ownerId: string;
  ownerName: string;
  uploadedAt: string;
  updatedAt: string;
  pageCount: number;
  chunkCount: number;
  wordCount: number;
  accessCount: number;
  embeddingModel: "gemini-embedding-2" | "hybrid-lexical";
  injectionFlags: number;
  permissions: DocumentPermissions;
  rawTextPreview: string;
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  documentTitle: string;
  fileName: string;
  department: Department;
  sensitivity: SensitivityLevel;
  pageNumber: number;
  sectionTitle: string;
  chunkIndex: number;
  text: string;
  tokenCount: number;
  embedding: number[];
  embeddingSource: "gemini-embedding-2" | "hybrid-lexical";
  hasInjectionPattern: boolean;
}

export interface RetrievalHit {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  fileName: string;
  department: Department;
  sensitivity: SensitivityLevel;
  pageNumber: number;
  sectionTitle: string;
  excerpt: string;
  semanticScore: number;
  bm25Score: number;
  rrfScore: number;
  finalScore: number;
  hasInjectionPattern: boolean;
}

export interface RetrievalTrace {
  query: string;
  mode: "hybrid" | "semantic" | "keyword";
  totalChunksInIndex: number;
  authorizedDocCount: number;
  totalDocCount: number;
  candidateChunkCount: number;
  returnedChunkCount: number;
  deniedDocTitlesRedactedCount: number;
  embeddingSource: "gemini-embedding-2" | "hybrid-lexical";
  latencyMs: number;
  injectionWarnings: number;
}

export interface CitationRef {
  index: number;
  chunkId: string;
  documentId: string;
  documentTitle: string;
  fileName: string;
  pageNumber: number;
  sectionTitle: string;
  score: number;
  excerpt: string;
  revoked?: boolean;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  citations?: CitationRef[];
  grounded?: boolean;
  insufficientContext?: boolean;
  latencyMs?: number;
  trace?: RetrievalTrace;
  feedback?: "up" | "down" | null;
  feedbackNote?: string;
}

export interface Conversation {
  id: string;
  ownerId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  action:
    | "LOGIN"
    | "REGISTER"
    | "DOCUMENT_UPLOAD"
    | "DOCUMENT_DELETE"
    | "PERMISSION_UPDATE"
    | "ROLE_UPDATE"
    | "SEMANTIC_SEARCH"
    | "RAG_QUERY"
    | "ACCESS_DENIED"
    | "INJECTION_NEUTRALIZED"
    | "DOCUMENT_SUMMARIZE"
    | "DOCUMENT_COMPARE"
    | "EVAL_RUN";
  resourceType: "auth" | "document" | "permission" | "query" | "evaluation";
  resourceId?: string;
  resourceName?: string;
  status: "ALLOWED" | "DENIED" | "FLAGGED";
  detail: string;
}

export interface SearchStatEntry {
  id: string;
  timestamp: string;
  userId: string;
  userRole: UserRole;
  query: string;
  mode: "hybrid" | "semantic" | "keyword" | "rag";
  resultCount: number;
  latencyMs: number;
}

export interface EvalCaseResult {
  id: string;
  category: "retrieval" | "rbac_security" | "prompt_injection" | "insufficient_context";
  personaRole: UserRole;
  query: string;
  expectedDocIds: string[];
  forbiddenDocIds: string[];
  retrievedDocIds: string[];
  precisionAtK: number;
  recallAtK: number;
  reciprocalRank: number;
  leakedForbidden: boolean;
  passed: boolean;
  latencyMs: number;
  note: string;
}

export interface EvalSummaryReport {
  runAt: string;
  totalCases: number;
  passedCases: number;
  avgPrecisionAtK: number;
  avgRecallAtK: number;
  mrr: number;
  avgLatencyMs: number;
  securityPassRate: number;
  zeroLeakageVerified: boolean;
  cases: EvalCaseResult[];
}

export interface StoreState {
  users: UserRecord[];
  documents: EnterpriseDocument[];
  chunks: DocumentChunk[];
  conversations: Conversation[];
  auditLogs: AuditLogEntry[];
  searchStats: SearchStatEntry[];
  lastEvalReport: EvalSummaryReport | null;
}
