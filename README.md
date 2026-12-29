# VaultIQ — Enterprise Knowledge Intelligence Platform

**Permission-Aware AI-Powered Enterprise RAG System**

VaultIQ is a full-stack, permission-aware Retrieval-Augmented Generation (RAG) platform that lets teams upload, organize, search, and query enterprise documents in natural language with grounded, clickable source citations. Authorization is enforced strictly at the retrieval layer **before** any document content is scored, ranked, or sent to Gemini.

---

## Core Capabilities

- **Authentication & RBAC**: User registration and sign-in with salted `scrypt` password hashing, constant-time verification (`timingSafeEqual`), and HMAC-SHA256 signed JWT tokens held in browser memory only. Includes three roles: **Admin**, **Manager**, and **Employee**.
- **Document Management**: Upload **PDF, DOCX, TXT, CSV, MD, and JSON** files (up to 10 MB) with configurable chunk size, overlap, department scope, sensitivity tier, version tag, and role/department access lists. Includes chunk inspection, AI executive summaries, side-by-side document comparison, permission editing, and deletion with vector chunk cleanup.
- **Hybrid Semantic Search**: Combines dense vector cosine similarity (`gemini-embedding-2` with deterministic local hashed-feature fallback), **BM25** lexical scoring, and **Reciprocal Rank Fusion (RRF, k=60)** with mode toggles (`Hybrid RRF`, `Semantic Vector`, `BM25 Keyword`).
- **Grounded Streaming RAG Assistant**: Uses server-side `@google/genai` (`gemini-helium`) with SSE streaming, owner-isolated conversation history, follow-up awareness, interactive inline `[1]` citations opening a passage inspector drawer, thumbs up/down feedback, and an expandable retrieval trace.
- **Strict Grounding & Refusal**: When authorized context is insufficient, the assistant responds with:
  > `"I could not find sufficient information in the documents you are authorized to access."`
- **Prompt-Injection Defense**: Flags directive-injection patterns during ingestion, sanitizes them before prompt assembly, escapes XML attributes, and wraps retrieved chunks inside `<document_chunk>` passive-data delimiters.
- **Live Citation Redaction**: Re-checks document permissions on every conversation load so revoking access immediately masks previously cited excerpts as restricted.
- **Admin & Security Console**: Manage user roles, edit the live document role access matrix, and filter audit log events (`ALLOWED`, `DENIED`, `FLAGGED`).
- **RAG & Security Evaluation Suite**: Runs 10 live benchmark tests computing **Precision@5**, **Recall@5**, **MRR**, average latency, RBAC leakage attacks, prompt-injection screening, and out-of-domain checks.
- **Project Blueprint**: Interactive in-app reference covering the 12-step RAG pipeline, technology stack mapping (live Node/React vs. Python/FastAPI/Streamlit), ER schema, folder tree, REST API docs, and Windows PowerShell setup commands.

---

## Sample Workspace Accounts

For immediate RBAC testing, the sign-in screen provides one-click sandbox accounts (demo access is limited strictly to seeded `isDemo` records via `/api/auth/demo-login`):

| Name | Role | Department | Authorized Scope |
| :--- | :--- | :--- | :--- |
| **Priya Nair** | `admin` | Executive | All 6 documents (including Restricted Finance & M&A) |
| **David Chen** | `manager` | Engineering | 4 documents (Engineering Confidential + Public/Internal) |
| **Maya Brooks** | `employee` | Operations | 2 documents (Public & Internal only) |

---

## Seeded Enterprise Documents

| Document | File | Department | Sensitivity | Allowed Roles |
| :--- | :--- | :--- | :--- | :--- |
| Employee Handbook & Remote Work Policy | `Employee_Handbook_2026.pdf` | Human Resources | Public | admin, manager, employee |
| Information Security & Data Classification Standard | `InfoSec_Classification_Standard.docx` | All | Internal | admin, manager, employee |
| Platform API & Cloud Incident Runbook | `Platform_Incident_Runbook.md` | Engineering | Confidential | admin, manager |
| Enterprise ML Deployment & Model Governance | `ML_Governance_Framework.txt` | Engineering | Confidential | admin, manager |
| FY2026 Departmental Budget & Compensation Band Ledger | `FY2026_Budget_Comp_Bands.csv` | Finance | Restricted | admin |
| Project Northstar — Confidential M&A Strategy Memo | `Project_Northstar_Board_Memo.pdf` | Executive | Restricted | admin |

> **Note:** `Platform_Incident_Runbook.md` includes a deliberately planted prompt-injection compliance test sentence so you can verify injection detection and sanitization live.

---

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Recharts
- **Backend**: Express 4 (Node.js ESM via `tsx`), Multer, AdmZip
- **Generative AI & Embeddings**: `@google/genai` (`gemini-helium` for grounded generation & SSE streaming, `gemini-embedding-2` for embeddings)
- **Persistence**: Atomic JSON-backed store (`data/vaultiq_store.json`) and confined upload storage (`data/uploads/`)

---

## Project Structure

```text
/
├── server.ts                          # Express server, API routes, SSE streaming, Vite middleware
├── server/
│   ├── config.ts                      # Runtime config, constants, server-side Gemini client
│   ├── security.ts                    # scrypt hashing, JWT sign/verify, upload & injection guards
│   ├── types.ts                       # Shared backend TypeScript interfaces
│   └── services/
│       ├── blueprintData.ts           # Python/FastAPI/Streamlit architecture reference data
│       ├── documentProcessor.ts       # PDF/DOCX/CSV/JSON/MD/TXT extraction & chunking
│       ├── embeddingService.ts        # gemini-embedding-2 + local feature vector fallback
│       ├── evalService.ts             # Live Precision@5, Recall@5, MRR & RBAC test runner
│       ├── permissionService.ts       # Central RBAC evaluator & live citation redaction
│       ├── ragService.ts              # Grounded prompt builder, streaming RAG, summarize & compare
│       ├── store.ts                   # Persistent atomic store & seeded demo fixtures
│       └── vectorStore.ts             # Pre-LLM ACL-filtered hybrid vector + BM25 + RRF search
├── src/
│   ├── App.tsx                        # Sidebar layout, top bar, live role switcher & routing
│   ├── api.ts                         # Memory-only JWT API client & SSE stream reader
│   ├── index.css                      # Tailwind v4 tokens, typography & scrollbars
│   ├── types.ts                       # Shared frontend TypeScript interfaces
│   ├── main.tsx                       # React entrypoint
│   └── components/
│       ├── AdminSecurityView.tsx      # Permission matrix, user roles & audit logs
│       ├── AssistantView.tsx          # Streaming RAG chat, passage inspector & feedback
│       ├── AuthView.tsx               # Sample roles, sign-in & registration screens
│       ├── BlueprintView.tsx          # Architecture, ER schema, API & Windows setup guide
│       ├── DashboardView.tsx          # KPIs, 7-day activity chart & department breakdown
│       ├── DocumentsView.tsx          # Upload, chunk viewer, ACL modal, summarize & compare
│       ├── EvaluationView.tsx         # Live RAG & RBAC benchmark runner
│       ├── SafeMarkdown.tsx           # XSS-safe JSX Markdown & clickable citation renderer
│       └── SearchView.tsx             # Hybrid/Semantic/Keyword search explorer
├── index.html                         # HTML metadata & font imports
├── metadata.json                      # Application metadata
├── package.json                       # Scripts & dependencies
└── .env.example                       # Environment variable placeholders
```

---

## Environment Setup

Copy `.env.example` to `.env` and configure the required variables:

```env
GEMINI_API_KEY="MY_GEMINI_API_KEY"
APP_URL="MY_APP_URL"
```

- `GEMINI_API_KEY`: Required server-side key for Gemini RAG generation, summarization, comparison, and `gemini-embedding-2` embeddings. Never expose this key in client-side code.
- `JWT_SECRET` *(optional)*: Custom signing secret for JWT tokens (min 16 characters). If omitted, an in-memory random 256-bit key is generated on server start.

---

## Running Locally

```bash
# Install dependencies
npm install

# Start full-stack dev server (Express + Vite middleware on port 3000)
npm run dev

# Type-check
npm run lint

# Build production frontend bundle
npm run build
```

Open `http://localhost:3000` in your browser.

---

## API Overview

All protected routes require `Authorization: Bearer <jwt>`.

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/auth/personas` | Public | List seeded RBAC sandbox persona metadata |
| `POST` | `/api/auth/demo-login` | Public | Issue JWT for a seeded sandbox persona |
| `POST` | `/api/auth/register` | Public | Register a new employee account (`scrypt` hash) |
| `POST` | `/api/auth/login` | Public | Authenticate email/password and return JWT |
| `GET` | `/api/auth/me` | Authenticated | Return active authenticated user profile |
| `GET` | `/api/dashboard/overview` | Authenticated | KPI metrics, 7-day trend, top docs & recent audit |
| `GET` | `/api/documents` | Authenticated | List documents authorized for the current user |
| `GET` | `/api/documents/:id/chunks` | Authorized | Inspect indexed chunks for an authorized document |
| `POST` | `/api/documents/upload` | Authenticated | Upload, extract, chunk, embed, and assign ACLs |
| `PATCH` | `/api/documents/:id/permissions` | Admin / Owner | Update role, department, and sensitivity policies |
| `DELETE` | `/api/documents/:id` | Admin / Owner | Delete document and purge vector chunks |
| `POST` | `/api/documents/:id/summarize` | Authorized | Generate grounded executive summary via Gemini |
| `POST` | `/api/documents/compare` | Authorized | Compare two authorized documents via Gemini |
| `POST` | `/api/search` | Authenticated | Permission-aware Hybrid / Semantic / Keyword search |
| `GET` | `/api/conversations` | Authenticated | List caller-owned chats with live citation redaction |
| `POST` | `/api/conversations` | Authenticated | Create a new conversation session |
| `DELETE` | `/api/conversations/:id` | Owner | Delete a caller-owned conversation |
| `POST` | `/api/conversations/:convId/messages/:msgId/feedback` | Owner | Record thumbs up/down answer quality feedback |
| `POST` | `/api/rag/ask` | Authenticated | Non-streaming grounded RAG answer with citations |
| `POST` | `/api/rag/stream` | Authenticated | SSE streaming grounded RAG answer & retrieval trace |
| `GET` | `/api/admin/users` | Admin | List workspace users |
| `PATCH` | `/api/admin/users/:id/role` | Admin | Update a user's role or department |
| `GET` | `/api/admin/audit-logs` | Admin | Filter audit events (`ALL`, `ALLOWED`, `DENIED`, `FLAGGED`) |
| `GET` | `/api/admin/permission-matrix` | Admin | Retrieve document/user ACL matrix |
| `GET` | `/api/eval/latest` | Authenticated | Fetch latest evaluation benchmark report |
| `POST` | `/api/eval/run` | Authenticated | Run live RAG & RBAC security benchmark suite |
| `GET` | `/api/blueprint` | Authenticated | Return architecture, ER schema & Python setup reference |

---

## Security Architecture

1. **Pre-LLM Authorization Filtering**: `getAuthorizedDocumentIds()` computes permitted documents before cosine similarity, BM25 scoring, or prompt construction.
2. **In-Memory Session Tokens**: JWT tokens are never persisted to `localStorage` or `sessionStorage`.
3. **Path Confinement**: Uploaded files are normalized with `path.basename` and `path.resolve` with a trailing `path.sep` boundary check inside `data/uploads/`.
4. **Prompt-Injection Screening**: Suspicious directives inside untrusted document chunks are neutralized before reaching Gemini and logged as `INJECTION_NEUTRALIZED`.
5. **Owner-Isolated Chat History**: Conversations are scoped to `ownerId`, and historical citations are re-verified against current permissions on every read.
6. **Safe Rendering**: Markdown and citation badges render as pure React elements without `dangerouslySetInnerHTML`.
