export const PROJECT_BLUEPRINT = {
  title: "Enterprise Knowledge Intelligence Platform — Reference Architecture",
  subtitle: "Permission-Aware AI-Powered Enterprise RAG System (Production & AIML Student Guide)",
  techStack: [
    {
      layer: "Frontend UI",
      liveRuntime: "React 19 + TypeScript + Tailwind CSS v4 + Recharts",
      pythonEquivalent: "Streamlit + Custom Enterprise CSS",
      rationale: "Provides responsive document management, SSE streaming RAG chat, permission matrices, and interactive evaluation charts.",
    },
    {
      layer: "Backend API",
      liveRuntime: "Express.js (Node.js ESM + tsx) REST & SSE API",
      pythonEquivalent: "FastAPI + Pydantic v2 + Uvicorn",
      rationale: "Async-friendly API layer enforcing server-side JWT verification, RBAC authorization, and multipart document uploads.",
    },
    {
      layer: "Generative AI",
      liveRuntime: "Google Gemini API (@google/genai — gemini-helium)",
      pythonEquivalent: "Google GenAI Python SDK (google-genai)",
      rationale: "Fast, grounded natural-language synthesis with system instructions, low-latency streaming, and XML chunk isolation.",
    },
    {
      layer: "Embeddings & Search",
      liveRuntime: "gemini-embedding-2 + BM25 + Reciprocal Rank Fusion (k=60)",
      pythonEquivalent: "Sentence Transformers (all-MiniLM-L6-v2) + ChromaDB + BM25",
      rationale: "Hybrid dense + lexical retrieval outperforms dense-only search on policy IDs, acronyms, and exact clauses.",
    },
    {
      layer: "Document Extraction",
      liveRuntime: "PDF Flate stream parser + DOCX XML (AdmZip) + CSV/JSON/MD/TXT",
      pythonEquivalent: "PyMuPDF (fitz) + python-docx + Pandas",
      rationale: "Extracts clean text while preserving page numbers, section titles, and overlapping sentence boundaries.",
    },
    {
      layer: "Auth & Security",
      liveRuntime: "scrypt hashing + timingSafeEqual + HMAC-SHA256 JWT + Pre-LLM RBAC",
      pythonEquivalent: "Argon2/bcrypt + python-jose JWT + FastAPI Dependencies",
      rationale: "Strict server-side permission filtering runs BEFORE vector scoring and prompt assembly to guarantee zero data leakage.",
    },
  ],
  folderStructure: `enterprise_knowledge_intelligence/
├── backend/
│   ├── main.py                     # FastAPI entry point & CORS middleware
│   ├── config.py                   # Pydantic BaseSettings & env vars
│   ├── database.py                 # SQLAlchemy engine & PostgreSQL session
│   ├── auth.py                     # JWT creation/validation & Argon2 hashing
│   ├── security.py                 # RBAC dependencies & prompt-injection sanitizer
│   ├── models/
│   │   ├── user.py                 # User & Role ORM tables
│   │   ├── document.py             # Document & Version ORM tables
│   │   ├── permission.py           # DocumentPermission ACL table
│   │   └── conversation.py         # Conversation, Message & AuditLog tables
│   ├── schemas/
│   │   └── api_schemas.py          # Pydantic request/response contracts
│   ├── routes/
│   │   ├── auth_routes.py          # /register, /login, /me
│   │   ├── document_routes.py      # /upload, /list, /permissions, /delete
│   │   ├── search_routes.py        # /search (hybrid/semantic/keyword)
│   │   ├── rag_routes.py           # /ask, /stream (SSE), /summarize, /compare
│   │   └── admin_routes.py         # /users, /audit-logs, /analytics, /eval
│   └── services/
│       ├── document_processor.py   # PyMuPDF, python-docx, Pandas, chunking
│       ├── embedding_service.py    # SentenceTransformers / Gemini embeddings
│       ├── vector_store.py         # ChromaDB wrapper with metadata ACL filter
│       ├── permission_service.py   # Central can_view_document() evaluator
│       ├── retrieval_service.py    # Pre-LLM ACL filter + Hybrid RRF reranker
│       └── rag_service.py          # Grounded Gemini prompt & citation builder
├── frontend/
│   ├── app.py                      # Streamlit entrypoint & session guard
│   ├── pages/
│   │   ├── 1_Dashboard.py
│   │   ├── 2_Documents.py
│   │   ├── 3_AI_Assistant.py
│   │   ├── 4_Semantic_Search.py
│   │   └── 5_Admin_Security.py
│   └── styles/enterprise.css
├── data/uploads/
├── vector_db/
├── tests/
│   ├── test_auth_rbac.py
│   ├── test_retrieval_leakage.py
│   └── test_rag_evaluation.py
├── scripts/seed_sample_data.py
├── .env.example
├── requirements.txt
└── README.md`,
  erTables: [
    {
      name: "users",
      pk: "id (UUID)",
      columns: ["email (UNIQUE)", "name", "role (admin|manager|employee)", "department", "password_hash", "created_at"],
    },
    {
      name: "documents",
      pk: "id (UUID)",
      columns: ["title", "file_name", "file_type", "department", "sensitivity", "version", "owner_id (FK -> users.id)", "page_count", "chunk_count"],
    },
    {
      name: "document_permissions",
      pk: "id (UUID)",
      columns: ["document_id (FK -> documents.id)", "allowed_roles (JSONB)", "allowed_departments (JSONB)", "allowed_user_ids (JSONB)", "updated_at"],
    },
    {
      name: "document_chunks (Vector Store)",
      pk: "chunk_id (TEXT)",
      columns: ["document_id (FK)", "page_number", "section_title", "chunk_text", "embedding (VECTOR)", "has_injection_flag"],
    },
    {
      name: "conversations & messages",
      pk: "id (UUID)",
      columns: ["owner_id (FK -> users.id)", "conversation_id (FK)", "role (user|assistant)", "content", "citations_json", "feedback (up|down)"],
    },
    {
      name: "audit_logs",
      pk: "id (UUID)",
      columns: ["timestamp", "user_id (FK)", "action", "resource_id", "status (ALLOWED|DENIED|FLAGGED)", "detail"],
    },
  ],
  apiDocs: [
    { method: "POST", path: "/api/auth/register", auth: "Public", desc: "Register new employee account with scrypt password hash" },
    { method: "POST", path: "/api/auth/login", auth: "Public", desc: "Authenticate credentials and issue signed HS256 JWT" },
    { method: "POST", path: "/api/auth/demo-login", auth: "Public", desc: "Issue JWT for seeded RBAC sandbox persona (Admin/Manager/Employee)" },
    { method: "GET", path: "/api/documents", auth: "Bearer JWT", desc: "List strictly authorized documents for authenticated user" },
    { method: "POST", path: "/api/documents/upload", auth: "Bearer JWT", desc: "Upload PDF/DOCX/TXT/CSV/MD/JSON, extract, chunk, embed & set ACL" },
    { method: "PATCH", path: "/api/documents/:id/permissions", auth: "Admin / Owner", desc: "Update role, department, and explicit user permissions" },
    { method: "DELETE", path: "/api/documents/:id", auth: "Admin / Owner", desc: "Delete document metadata and purge associated vector chunks" },
    { method: "POST", path: "/api/documents/:id/summarize", auth: "Authorized", desc: "Generate grounded AI executive summary via Gemini" },
    { method: "POST", path: "/api/documents/compare", auth: "Authorized", desc: "Compare two authorized documents side-by-side with Gemini" },
    { method: "POST", path: "/api/search", auth: "Bearer JWT", desc: "Permission-aware hybrid (Vector + BM25 + RRF) semantic search" },
    { method: "POST", path: "/api/rag/ask", auth: "Bearer JWT", desc: "Grounded Q&A returning answer, inline citations & retrieval trace" },
    { method: "POST", path: "/api/rag/stream", auth: "Bearer JWT", desc: "SSE streaming RAG endpoint with live token deltas & citations" },
    { method: "GET", path: "/api/conversations", auth: "Bearer JWT", desc: "Owner-isolated chat history with live permission citation redaction" },
    { method: "GET", path: "/api/admin/audit-logs", auth: "Admin", desc: "Retrieve document access, denied attempts, and injection alerts" },
    { method: "POST", path: "/api/eval/run", auth: "Bearer JWT", desc: "Run live Precision@K, Recall@K, MRR, and RBAC leakage benchmark" },
  ],
  windowsCommands: `# 1. Create and activate Python virtual environment (Windows PowerShell)
python -m venv .venv
.\\.venv\\Scripts\\Activate.ps1

# 2. Upgrade pip and install core AIML + FastAPI + RAG packages
python -m pip install --upgrade pip
pip install fastapi uvicorn pydantic sqlalchemy python-multipart
pip install google-genai sentence-transformers chromadb pymupdf python-docx pandas
pip install python-jose[cryptography] passlib[argon2] streamlit requests python-dotenv

# 3. Copy environment template and set your GEMINI_API_KEY
Copy-Item .env.example .env

# 4. Run database initialization and seed sample users & docs
python scripts/seed_sample_data.py

# 5. Start FastAPI backend (Terminal 1)
uvicorn backend.main:app --reload --port 8000

# 6. Start Streamlit frontend (Terminal 2)
streamlit run frontend/app.py --server.port 8501

# 7. Run security & RAG evaluation test suite
pytest tests/ -v`,
  roadmap: [
    { phase: "Phase 1–2", title: "Foundation, Auth & Database", detail: "Environment setup, PostgreSQL/SQLite schema, Argon2 hashing, JWT auth, RBAC middleware." },
    { phase: "Phase 3–5", title: "Ingestion & Vector Store", detail: "PDF/DOCX/CSV extraction, recursive overlapping chunking, embedding generation, ChromaDB metadata ACL." },
    { phase: "Phase 6–7", title: "Permission-Aware Hybrid Retrieval", detail: "Pre-LLM document ACL filtering, dense cosine + BM25 + RRF ranking, zero-leakage verification." },
    { phase: "Phase 8–9", title: "Grounded Gemini RAG & Citations", detail: "XML untrusted context wrapping, prompt-injection sanitization, strict insufficient-context refusal." },
    { phase: "Phase 10–11", title: "Enterprise UI & Admin Analytics", detail: "Streaming assistant, passage inspector, permission matrix, audit logs, query analytics." },
    { phase: "Phase 12–14", title: "Evaluation, Security Tests & Deployment", detail: "Precision@K, Recall@K, MRR benchmarks, RBAC attack tests, Docker deployment & documentation." },
  ],
};
