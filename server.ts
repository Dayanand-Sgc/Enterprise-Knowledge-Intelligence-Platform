import crypto from "crypto";
import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import express from "express";
import multer from "multer";
import {
  GEMINI_MODEL,
  INSUFFICIENT_CONTEXT_MESSAGE,
  MAX_UPLOAD_BYTES,
  PORT,
  getGeminiClient,
} from "./server/config.ts";
import {
  hashPassword,
  resolveSafeUploadPath,
  signJwt,
  toSafeUser,
  validateUploadedFile,
  verifyJwt,
  verifyPassword,
} from "./server/security.ts";
import { PROJECT_BLUEPRINT } from "./server/services/blueprintData.ts";
import { chunkDocumentPages, extractDocumentContent } from "./server/services/documentProcessor.ts";
import { generateEmbeddingsBatch } from "./server/services/embeddingService.ts";
import { runEvaluationSuite } from "./server/services/evalService.ts";
import {
  canDeleteDocument,
  canManagePermissions,
  canViewDocument,
  getAuthorizedDocumentIds,
  redactCitationsForUser,
} from "./server/services/permissionService.ts";
import {
  GROUNDED_SYSTEM_INSTRUCTION,
  compareAuthorizedDocuments,
  generateGroundedAnswer,
  prepareAuthorizedRagContext,
  summarizeAuthorizedDocument,
} from "./server/services/ragService.ts";
import {
  appendAuditLog,
  getStore,
  persistStore,
  recordSearchStat,
} from "./server/services/store.ts";
import { searchAuthorizedChunks } from "./server/services/vectorStore.ts";
import type {
  ChatMessage,
  Conversation,
  Department,
  EnterpriseDocument,
  SafeUser,
  SensitivityLevel,
  UserRole,
} from "./server/types.ts";

dotenv.config();

declare global {
  namespace Express {
    interface Request {
      authUser?: SafeUser;
    }
  }
}

const VALID_ROLES = new Set<UserRole>(["admin", "manager", "employee"]);
const VALID_DEPARTMENTS = new Set<Department>([
  "All",
  "Executive",
  "Engineering",
  "Human Resources",
  "Finance",
  "Operations",
]);
const VALID_SENSITIVITIES = new Set<SensitivityLevel>([
  "Public",
  "Internal",
  "Confidential",
  "Restricted",
]);

function normalizeArray<T extends string>(raw: unknown, allowed: Set<T>, fallback: T[]): T[] {
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const clean = parsed.filter((v): v is T => typeof v === "string" && allowed.has(v as T));
        return clean.length > 0 ? Array.from(new Set(clean)) : fallback;
      }
    } catch {
      const parts = raw
        .split(",")
        .map((s) => s.trim())
        .filter((v): v is T => allowed.has(v as T));
      return parts.length > 0 ? Array.from(new Set(parts)) : fallback;
    }
  }
  if (Array.isArray(raw)) {
    const clean = raw.filter((v): v is T => typeof v === "string" && allowed.has(v as T));
    return clean.length > 0 ? Array.from(new Set(clean)) : fallback;
  }
  return fallback;
}

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "An unexpected server error occurred.";
}

function requireAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required. Missing Bearer token." });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyJwt(token);
  if (!payload) {
    res.status(401).json({ error: "Session expired or invalid token. Please sign in again." });
    return;
  }
  const store = getStore();
  const userRecord = store.users.find((u) => u.id === payload.sub);
  if (!userRecord) {
    res.status(401).json({ error: "User account no longer exists." });
    return;
  }
  req.authUser = toSafeUser(userRecord);
  next();
}

function requireAdmin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  if (!req.authUser || req.authUser.role !== "admin") {
    res.status(403).json({ error: "Administrator privileges are required for this action." });
    return;
  }
  next();
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

async function startServer(): Promise<void> {
  // Initialize persistent seeded store on boot
  getStore();

  const app = express();
  app.use(express.json({ limit: "2mb" }));

  // Basic security headers appropriate for AI Studio preview iframe
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });

  // Public persona metadata (names/roles only, zero secrets)
  app.get("/api/auth/personas", (_req, res) => {
    const store = getStore();
    const personas = store.users
      .filter((u) => u.isDemo)
      .map((u) => ({
        id: u.id,
        name: u.name,
        title: u.title,
        email: u.email,
        role: u.role,
        department: u.department,
        avatarUrl: u.avatarUrl,
      }));
    res.json({ personas });
  });

  app.post("/api/auth/demo-login", (req, res) => {
    const personaId = typeof req.body?.personaId === "string" ? req.body.personaId.trim() : "";
    const store = getStore();
    const user = store.users.find((u) => u.id === personaId && u.isDemo);
    if (!user) {
      res.status(404).json({ error: "Requested sandbox account was not found." });
      return;
    }
    const token = signJwt(user);
    appendAuditLog({
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: "LOGIN",
      resourceType: "auth",
      resourceName: `${user.role} workspace session`,
      status: "ALLOWED",
      detail: `Signed in via RBAC sandbox (${user.department}).`,
    });
    res.json({ token, user: toSafeUser(user) });
  });

  app.post("/api/auth/register", (req, res) => {
    try {
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      const departmentRaw =
        typeof req.body?.department === "string" ? (req.body.department as Department) : "Operations";
      const department: Department = VALID_DEPARTMENTS.has(departmentRaw) && departmentRaw !== "All"
        ? departmentRaw
        : "Operations";

      if (name.length < 2) {
        res.status(400).json({ error: "Please provide your full name (at least 2 characters)." });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: "Please provide a valid email address." });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: "Password must be at least 8 characters long." });
        return;
      }

      const store = getStore();
      if (store.users.some((u) => u.email.toLowerCase() === email)) {
        res.status(409).json({ error: "An account with that email already exists." });
        return;
      }

      const { hash, salt } = hashPassword(password);
      // Least-privilege default: all self-registered accounts begin as "employee"
      const newUser = {
        id: `usr-${crypto.randomUUID().slice(0, 8)}`,
        email,
        name,
        title: `${department} Associate`,
        role: "employee" as UserRole,
        department,
        avatarUrl: "",
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: new Date().toISOString(),
        isDemo: false,
      };
      store.users.push(newUser);
      persistStore();

      const token = signJwt(newUser);
      appendAuditLog({
        userId: newUser.id,
        userName: newUser.name,
        userRole: newUser.role,
        action: "REGISTER",
        resourceType: "auth",
        resourceName: newUser.email,
        status: "ALLOWED",
        detail: `New employee account registered in ${department}.`,
      });
      res.status(201).json({ token, user: toSafeUser(newUser) });
    } catch (err) {
      res.status(500).json({ error: extractErrorMessage(err) });
    }
  });

  app.post("/api/auth/login", (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    const store = getStore();
    const user = store.users.find((u) => u.email.toLowerCase() === email);
    if (!user || user.isDemo || !user.passwordHash) {
      res.status(401).json({
        error: "Invalid email or password. Use the role selector cards to access sample accounts.",
      });
      return;
    }

    if (!verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    const token = signJwt(user);
    appendAuditLog({
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: "LOGIN",
      resourceType: "auth",
      resourceName: user.email,
      status: "ALLOWED",
      detail: "Authenticated via email and scrypt-verified password.",
    });
    res.json({ token, user: toSafeUser(user) });
  });

  app.get("/api/auth/me", requireAuth, (req, res) => {
    res.json({ user: req.authUser });
  });

  // Dashboard analytics tailored to caller visibility
  app.get("/api/dashboard/overview", requireAuth, (req, res) => {
    const user = req.authUser!;
    const store = getStore();
    const authorizedIds = getAuthorizedDocumentIds(user, store.documents);
    const authorizedDocs = store.documents.filter((d) => authorizedIds.has(d.id));
    const authorizedChunks = store.chunks.filter((c) => authorizedIds.has(c.documentId));

    const userQueries =
      user.role === "admin"
        ? store.searchStats
        : store.searchStats.filter((s) => s.userId === user.id || s.userRole === user.role);

    const avgLatencyMs =
      userQueries.length > 0
        ? Math.round(userQueries.reduce((acc, s) => acc + s.latencyMs, 0) / userQueries.length)
        : 0;

    // 7-day activity buckets
    const buckets: Array<{ date: string; label: string; queries: number; rag: number; search: number }> = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(Date.now() - i * 86400000);
      const isoDate = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString("en-US", { weekday: "short" });
      const dayStats = store.searchStats.filter((s) => s.timestamp.slice(0, 10) === isoDate);
      const ragCount = dayStats.filter((s) => s.mode === "rag").length;
      buckets.push({
        date: isoDate,
        label,
        queries: dayStats.length,
        rag: ragCount,
        search: dayStats.length - ragCount,
      });
    }

    // Department distribution across authorized docs
    const deptCounts = new Map<string, number>();
    for (const doc of authorizedDocs) {
      deptCounts.set(doc.department, (deptCounts.get(doc.department) ?? 0) + 1);
    }
    const departmentBreakdown = Array.from(deptCounts.entries()).map(([department, count]) => ({
      department,
      count,
    }));

    const topDocuments = [...authorizedDocs]
      .sort((a, b) => b.accessCount - a.accessCount)
      .slice(0, 5)
      .map((d) => ({
        id: d.id,
        title: d.title,
        department: d.department,
        sensitivity: d.sensitivity,
        fileType: d.fileType,
        accessCount: d.accessCount,
        chunkCount: d.chunkCount,
      }));

    const recentAudit = (
      user.role === "admin"
        ? store.auditLogs
        : store.auditLogs.filter((l) => l.userId === user.id || l.action === "ACCESS_DENIED")
    ).slice(0, 6);

    const deniedCount = store.auditLogs.filter((l) => l.status === "DENIED").length;
    const injectionFlaggedCount = store.auditLogs.filter((l) => l.status === "FLAGGED").length;

    res.json({
      stats: {
        authorizedDocuments: authorizedDocs.length,
        totalDocuments: store.documents.length,
        indexedChunks: authorizedChunks.length,
        totalUsers: store.users.length,
        totalQueries: store.searchStats.length,
        avgLatencyMs,
        blockedAttempts: deniedCount,
        injectionAlerts: injectionFlaggedCount,
      },
      activityTrend: buckets,
      departmentBreakdown,
      topDocuments,
      recentAudit,
      lastEvalReport: store.lastEvalReport,
    });
  });

  // Documents (strictly filtered to authorized docs unless admin)
  app.get("/api/documents", requireAuth, (req, res) => {
    const user = req.authUser!;
    const store = getStore();
    const search = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
    const departmentFilter = typeof req.query.department === "string" ? req.query.department : "All";

    const docs = store.documents
      .filter((doc) => canViewDocument(user, doc))
      .filter((doc) => departmentFilter === "All" || doc.department === departmentFilter)
      .filter(
        (doc) =>
          !search ||
          doc.title.toLowerCase().includes(search) ||
          doc.fileName.toLowerCase().includes(search) ||
          doc.description.toLowerCase().includes(search) ||
          doc.department.toLowerCase().includes(search)
      )
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

    res.json({
      documents: docs,
      hiddenCount: Math.max(0, store.documents.length - store.documents.filter((d) => canViewDocument(user, d)).length),
    });
  });

  app.get("/api/documents/:id/chunks", requireAuth, (req, res) => {
    const user = req.authUser!;
    const store = getStore();
    const doc = store.documents.find((d) => d.id === req.params.id);
    if (!doc) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    if (!canViewDocument(user, doc)) {
      appendAuditLog({
        userId: user.id,
        userName: user.name,
        userRole: user.role,
        action: "ACCESS_DENIED",
        resourceType: "document",
        resourceId: doc.id,
        resourceName: doc.title,
        status: "DENIED",
        detail: "Blocked direct chunk inspection request.",
      });
      res.status(403).json({ error: "You are not authorized to view this document." });
      return;
    }
    const chunks = store.chunks
      .filter((c) => c.documentId === doc.id)
      .map(({ embedding: _emb, ...rest }) => rest);
    res.json({ document: doc, chunks });
  });

  app.post("/api/documents/upload", requireAuth, upload.single("file"), async (req, res) => {
    try {
      const user = req.authUser!;
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: "Please attach a document file to upload." });
        return;
      }

      const { fileType } = validateUploadedFile(file.originalname, file.size);
      const titleInput = typeof req.body?.title === "string" ? req.body.title.trim() : "";
      const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
      const version = typeof req.body?.version === "string" && req.body.version.trim() ? req.body.version.trim() : "v1.0";

      const deptRaw = (typeof req.body?.department === "string" ? req.body.department : user.department) as Department;
      const department: Department = VALID_DEPARTMENTS.has(deptRaw) ? deptRaw : user.department;

      const sensRaw = (typeof req.body?.sensitivity === "string" ? req.body.sensitivity : "Internal") as SensitivityLevel;
      const sensitivity: SensitivityLevel = VALID_SENSITIVITIES.has(sensRaw) ? sensRaw : "Internal";

      const chunkSize = Number(req.body?.chunkSize) || 720;
      const chunkOverlap = Number(req.body?.chunkOverlap) || 140;

      const allowedRoles = normalizeArray<UserRole>(req.body?.allowedRoles, VALID_ROLES, [
        "admin",
        user.role,
      ]);
      if (!allowedRoles.includes("admin")) allowedRoles.push("admin");

      const allowedDepartments = normalizeArray<Department>(
        req.body?.allowedDepartments,
        VALID_DEPARTMENTS,
        [department]
      );

      let allowedUserIds: string[] = [];
      if (typeof req.body?.allowedUserIds === "string" && req.body.allowedUserIds.trim()) {
        try {
          const parsed = JSON.parse(req.body.allowedUserIds);
          if (Array.isArray(parsed)) {
            allowedUserIds = parsed.filter((id): id is string => typeof id === "string" && id.trim().length > 0);
          }
        } catch {
          allowedUserIds = [];
        }
      }

      const extracted = extractDocumentContent(file.buffer, fileType);
      const docId = `doc-${crypto.randomUUID().slice(0, 8)}`;
      const title =
        titleInput ||
        path
          .basename(file.originalname, path.extname(file.originalname))
          .replace(/[_-]+/g, " ")
          .trim();

      // Persist raw uploaded file safely inside UPLOAD_DIR with path confinement check
      const storedPath = resolveSafeUploadPath(`${docId}_${file.originalname}`);
      fs.writeFileSync(storedPath, file.buffer);

      const rawChunks = chunkDocumentPages({
        documentId: docId,
        documentTitle: title,
        fileName: file.originalname,
        department,
        sensitivity,
        pages: extracted.pages,
        chunkSize,
        overlap: chunkOverlap,
      });

      const textsToEmbed = rawChunks.map(
        (c) => `${c.documentTitle} | ${c.sectionTitle}\n${c.text}`
      );
      const { vectors, source: embeddingSource } = await generateEmbeddingsBatch(textsToEmbed);

      const embeddedChunks = rawChunks.map((ch, idx) => ({
        ...ch,
        embedding: vectors[idx] ?? [],
        embeddingSource,
      }));

      const now = new Date().toISOString();
      const newDoc: EnterpriseDocument = {
        id: docId,
        title,
        fileName: file.originalname,
        fileType,
        fileSizeBytes: file.size,
        department,
        sensitivity,
        version,
        description:
          description ||
          `Uploaded ${fileType.toUpperCase()} document indexed into ${embeddedChunks.length} chunk(s).`,
        ownerId: user.id,
        ownerName: user.name,
        uploadedAt: now,
        updatedAt: now,
        pageCount: extracted.pageCount,
        chunkCount: embeddedChunks.length,
        wordCount: extracted.wordCount,
        accessCount: 0,
        embeddingModel: embeddingSource,
        injectionFlags: extracted.injectionFlags,
        permissions: {
          allowedRoles,
          allowedDepartments,
          allowedUserIds,
        },
        rawTextPreview: extracted.combinedText.slice(0, 600),
      };

      const store = getStore();
      store.documents.unshift(newDoc);
      store.chunks.push(...embeddedChunks);
      persistStore();

      appendAuditLog({
        userId: user.id,
        userName: user.name,
        userRole: user.role,
        action: "DOCUMENT_UPLOAD",
        resourceType: "document",
        resourceId: newDoc.id,
        resourceName: newDoc.title,
        status: extracted.injectionFlags > 0 ? "FLAGGED" : "ALLOWED",
        detail: `Indexed ${newDoc.pageCount} page(s) into ${newDoc.chunkCount} chunk(s) (${embeddingSource}).${extracted.injectionFlags > 0 ? ` Detected ${extracted.injectionFlags} directive pattern(s) marked for sanitization.` : ""}`,
      });

      res.status(201).json({ document: newDoc });
    } catch (err) {
      res.status(400).json({ error: extractErrorMessage(err) });
    }
  });

  app.patch("/api/documents/:id/permissions", requireAuth, (req, res) => {
    const user = req.authUser!;
    const store = getStore();
    const doc = store.documents.find((d) => d.id === req.params.id);
    if (!doc) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    if (!canManagePermissions(user, doc)) {
      res.status(403).json({ error: "Only administrators or document owners can update permissions." });
      return;
    }

    const allowedRoles = normalizeArray<UserRole>(req.body?.allowedRoles, VALID_ROLES, ["admin"]);
    if (!allowedRoles.includes("admin")) allowedRoles.push("admin");

    const allowedDepartments = normalizeArray<Department>(
      req.body?.allowedDepartments,
      VALID_DEPARTMENTS,
      [doc.department]
    );

    const allowedUserIds = Array.isArray(req.body?.allowedUserIds)
      ? req.body.allowedUserIds.filter((id: unknown): id is string => typeof id === "string")
      : doc.permissions.allowedUserIds;

    if (typeof req.body?.sensitivity === "string" && VALID_SENSITIVITIES.has(req.body.sensitivity as SensitivityLevel)) {
      doc.sensitivity = req.body.sensitivity as SensitivityLevel;
      for (const ch of store.chunks) {
        if (ch.documentId === doc.id) ch.sensitivity = doc.sensitivity;
      }
    }

    doc.permissions = { allowedRoles, allowedDepartments, allowedUserIds };
    doc.updatedAt = new Date().toISOString();
    persistStore();

    appendAuditLog({
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: "PERMISSION_UPDATE",
      resourceType: "permission",
      resourceId: doc.id,
      resourceName: doc.title,
      status: "ALLOWED",
      detail: `Updated ACL → Roles: [${allowedRoles.join(", ")}], Depts: [${allowedDepartments.join(", ")}], Users: ${allowedUserIds.length}.`,
    });

    res.json({ document: doc });
  });

  app.delete("/api/documents/:id", requireAuth, (req, res) => {
    const user = req.authUser!;
    const store = getStore();
    const docIdx = store.documents.findIndex((d) => d.id === req.params.id);
    if (docIdx === -1) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    const doc = store.documents[docIdx];
    if (!canDeleteDocument(user, doc)) {
      res.status(403).json({ error: "Only administrators or document owners can delete this document." });
      return;
    }

    store.documents.splice(docIdx, 1);
    const beforeChunks = store.chunks.length;
    store.chunks = store.chunks.filter((c) => c.documentId !== doc.id);
    const removedChunks = beforeChunks - store.chunks.length;
    persistStore();

    // Clean up raw upload file if present
    try {
      const storedPath = resolveSafeUploadPath(`${doc.id}_${doc.fileName}`);
      if (fs.existsSync(storedPath)) fs.unlinkSync(storedPath);
    } catch {
      // Ignore cleanup miss for seeded virtual docs
    }

    appendAuditLog({
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: "DOCUMENT_DELETE",
      resourceType: "document",
      resourceId: doc.id,
      resourceName: doc.title,
      status: "ALLOWED",
      detail: `Deleted document and purged ${removedChunks} vector chunk(s) from index.`,
    });

    res.json({ deletedId: doc.id, removedChunks });
  });

  app.post("/api/documents/:id/summarize", requireAuth, async (req, res) => {
    try {
      const user = req.authUser!;
      const store = getStore();
      const doc = store.documents.find((d) => d.id === req.params.id);
      if (!doc) {
        res.status(404).json({ error: "Document not found." });
        return;
      }
      if (!canViewDocument(user, doc)) {
        res.status(403).json({ error: "You are not authorized to summarize this document." });
        return;
      }
      const fullText = store.chunks
        .filter((c) => c.documentId === doc.id)
        .sort((a, b) => a.chunkIndex - b.chunkIndex)
        .map((c) => `[Page ${c.pageNumber} — ${c.sectionTitle}]\n${c.text}`)
        .join("\n\n");

      const summary = await summarizeAuthorizedDocument(user, doc, fullText);
      res.json({ documentId: doc.id, title: doc.title, summary });
    } catch (err) {
      res.status(502).json({ error: extractErrorMessage(err) });
    }
  });

  app.post("/api/documents/compare", requireAuth, async (req, res) => {
    try {
      const user = req.authUser!;
      const docAId = typeof req.body?.docAId === "string" ? req.body.docAId : "";
      const docBId = typeof req.body?.docBId === "string" ? req.body.docBId : "";
      if (!docAId || !docBId || docAId === docBId) {
        res.status(400).json({ error: "Select two distinct documents to compare." });
        return;
      }
      const store = getStore();
      const docA = store.documents.find((d) => d.id === docAId);
      const docB = store.documents.find((d) => d.id === docBId);
      if (!docA || !docB) {
        res.status(404).json({ error: "One or both selected documents were not found." });
        return;
      }
      if (!canViewDocument(user, docA) || !canViewDocument(user, docB)) {
        res.status(403).json({ error: "You are not authorized to compare one or both documents." });
        return;
      }
      const textA = store.chunks
        .filter((c) => c.documentId === docA.id)
        .sort((a, b) => a.chunkIndex - b.chunkIndex)
        .map((c) => c.text)
        .join("\n\n");
      const textB = store.chunks
        .filter((c) => c.documentId === docB.id)
        .sort((a, b) => a.chunkIndex - b.chunkIndex)
        .map((c) => c.text)
        .join("\n\n");

      const comparison = await compareAuthorizedDocuments(user, docA, textA, docB, textB);
      res.json({ comparison, docATitle: docA.title, docBTitle: docB.title });
    } catch (err) {
      res.status(502).json({ error: extractErrorMessage(err) });
    }
  });

  // Permission-aware semantic / hybrid search
  app.post("/api/search", requireAuth, async (req, res) => {
    try {
      const user = req.authUser!;
      const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
      const modeRaw = req.body?.mode;
      const mode: "hybrid" | "semantic" | "keyword" =
        modeRaw === "semantic" || modeRaw === "keyword" ? modeRaw : "hybrid";
      const topK = Math.max(1, Math.min(12, Number(req.body?.topK) || 6));
      const departmentFilter = typeof req.body?.department === "string" ? req.body.department : "All";

      if (!query) {
        res.status(400).json({ error: "Enter a search query." });
        return;
      }

      const store = getStore();
      const authorizedDocIds = getAuthorizedDocumentIds(user, store.documents);

      // Apply optional department filter strictly inside the authorized subset
      const scopedDocIds = new Set<string>();
      for (const doc of store.documents) {
        if (authorizedDocIds.has(doc.id) && (departmentFilter === "All" || doc.department === departmentFilter)) {
          scopedDocIds.add(doc.id);
        }
      }

      const { hits, trace } = await searchAuthorizedChunks({
        query,
        allChunks: store.chunks,
        authorizedDocIds: scopedDocIds,
        totalDocCount: store.documents.length,
        mode,
        topK,
        minScore: mode === "keyword" ? 0.05 : 0.16,
      });

      recordSearchStat({
        userId: user.id,
        userRole: user.role,
        query,
        mode,
        resultCount: hits.length,
        latencyMs: trace.latencyMs,
      });
      appendAuditLog({
        userId: user.id,
        userName: user.name,
        userRole: user.role,
        action: "SEMANTIC_SEARCH",
        resourceType: "query",
        resourceName: `${mode} search`,
        status: "ALLOWED",
        detail: `Returned ${hits.length} authorized chunk(s) out of ${trace.authorizedDocCount}/${trace.totalDocCount} accessible documents.`,
      });

      res.json({ hits, trace });
    } catch (err) {
      res.status(500).json({ error: extractErrorMessage(err) });
    }
  });

  // Conversation management (strictly owner-isolated + live citation redaction)
  app.get("/api/conversations", requireAuth, (req, res) => {
    const user = req.authUser!;
    const store = getStore();
    const docsById = new Map(store.documents.map((d) => [d.id, d]));

    const userConversations = store.conversations
      .filter((c) => c.ownerId === user.id)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .map((conv) => ({
        ...conv,
        messages: conv.messages.map((msg) => ({
          ...msg,
          citations: redactCitationsForUser(user, msg.citations, docsById),
        })),
      }));

    res.json({ conversations: userConversations });
  });

  app.post("/api/conversations", requireAuth, (req, res) => {
    const user = req.authUser!;
    const title = typeof req.body?.title === "string" && req.body.title.trim()
      ? req.body.title.trim().slice(0, 80)
      : "New Knowledge Session";
    const store = getStore();
    const now = new Date().toISOString();
    const conv: Conversation = {
      id: `conv-${crypto.randomUUID().slice(0, 8)}`,
      ownerId: user.id,
      title,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    store.conversations.unshift(conv);
    persistStore();
    res.status(201).json({ conversation: conv });
  });

  app.delete("/api/conversations/:id", requireAuth, (req, res) => {
    const user = req.authUser!;
    const store = getStore();
    const idx = store.conversations.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Conversation not found." });
      return;
    }
    if (store.conversations[idx].ownerId !== user.id) {
      res.status(403).json({ error: "You cannot delete another user's conversation." });
      return;
    }
    store.conversations.splice(idx, 1);
    persistStore();
    res.json({ deletedId: req.params.id });
  });

  // Feedback on assistant answer quality
  app.post("/api/conversations/:convId/messages/:msgId/feedback", requireAuth, (req, res) => {
    const user = req.authUser!;
    const store = getStore();
    const conv = store.conversations.find((c) => c.id === req.params.convId);
    if (!conv || conv.ownerId !== user.id) {
      res.status(404).json({ error: "Conversation not found." });
      return;
    }
    const msg = conv.messages.find((m) => m.id === req.params.msgId && m.role === "assistant");
    if (!msg) {
      res.status(404).json({ error: "Message not found." });
      return;
    }
    const rating = req.body?.rating === "up" || req.body?.rating === "down" ? req.body.rating : null;
    msg.feedback = rating;
    if (typeof req.body?.note === "string") msg.feedbackNote = req.body.note.slice(0, 300);
    persistStore();
    res.json({ ok: true, feedback: msg.feedback });
  });

  // Non-streaming RAG endpoint
  app.post("/api/rag/ask", requireAuth, async (req, res) => {
    try {
      const user = req.authUser!;
      const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
      const modeRaw = req.body?.mode;
      const mode: "hybrid" | "semantic" | "keyword" =
        modeRaw === "semantic" || modeRaw === "keyword" ? modeRaw : "hybrid";
      if (!question) {
        res.status(400).json({ error: "Question cannot be empty." });
        return;
      }

      const result = await generateGroundedAnswer({ user, question, mode });
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: extractErrorMessage(err) });
    }
  });

  // Streaming SSE RAG endpoint with conversation persistence & live citations
  app.post("/api/rag/stream", requireAuth, async (req, res) => {
    const user = req.authUser!;
    const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
    const conversationId = typeof req.body?.conversationId === "string" ? req.body.conversationId : "";
    const modeRaw = req.body?.mode;
    const mode: "hybrid" | "semantic" | "keyword" =
      modeRaw === "semantic" || modeRaw === "keyword" ? modeRaw : "hybrid";

    if (!question) {
      res.status(400).json({ error: "Question cannot be empty." });
      return;
    }

    const store = getStore();
    let conv: Conversation | undefined;
    if (conversationId) {
      conv = store.conversations.find((c) => c.id === conversationId);
      if (conv && conv.ownerId !== user.id) {
        res.status(403).json({ error: "Cross-user conversation access is prohibited." });
        return;
      }
    }
    if (!conv) {
      const now = new Date().toISOString();
      conv = {
        id: `conv-${crypto.randomUUID().slice(0, 8)}`,
        ownerId: user.id,
        title: question.length > 52 ? `${question.slice(0, 52)}…` : question,
        createdAt: now,
        updatedAt: now,
        messages: [],
      };
      store.conversations.unshift(conv);
    } else if (conv.messages.length === 0) {
      conv.title = question.length > 52 ? `${question.slice(0, 52)}…` : question;
    }

    const userMessage: ChatMessage = {
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      conversationId: conv.id,
      role: "user",
      content: question,
      createdAt: new Date().toISOString(),
    };

    const historyText = conv.messages
      .slice(-4)
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 300)}`)
      .join("\n");

    conv.messages.push(userMessage);
    conv.updatedAt = new Date().toISOString();
    persistStore();

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const started = performance.now();
    try {
      const prepared = await prepareAuthorizedRagContext({
        user,
        question,
        historyText,
        topK: 5,
        mode,
      });

      sendEvent("meta", {
        conversationId: conv.id,
        userMessageId: userMessage.id,
        trace: prepared.trace,
        citations: prepared.citations,
      });

      let fullAnswer = "";
      let insufficient = false;

      if (prepared.hits.length === 0) {
        fullAnswer = INSUFFICIENT_CONTEXT_MESSAGE;
        insufficient = true;
        sendEvent("delta", { text: fullAnswer });
      } else {
        const ai = getGeminiClient();
        if (!ai) {
          throw new Error(
            "Gemini API key is not configured on the server. Please verify GEMINI_API_KEY in Settings > Secrets."
          );
        }

        const stream = await ai.interactions.create({
          model: GEMINI_MODEL,
          system_instruction: GROUNDED_SYSTEM_INSTRUCTION,
          input: prepared.prompt,
          generation_config: { thinking_level: "low" },
          stream: true,
          store: false,
        });

        for await (const evt of stream) {
          if (evt.event_type === "step.delta" && evt.delta.type === "text" && evt.delta.text) {
            fullAnswer += evt.delta.text;
            sendEvent("delta", { text: evt.delta.text });
          }
        }

        if (!fullAnswer.trim()) {
          fullAnswer = INSUFFICIENT_CONTEXT_MESSAGE;
          sendEvent("delta", { text: fullAnswer });
        }
        insufficient = fullAnswer
          .toLowerCase()
          .includes("could not find sufficient information in the documents you are authorized");
      }

      const latencyMs = Math.round(performance.now() - started);
      const finalCitations = insufficient ? [] : prepared.citations;
      const assistantMessage: ChatMessage = {
        id: `msg-${crypto.randomUUID().slice(0, 8)}`,
        conversationId: conv.id,
        role: "assistant",
        content: fullAnswer.trim(),
        createdAt: new Date().toISOString(),
        citations: finalCitations,
        grounded: true,
        insufficientContext: insufficient,
        latencyMs,
        trace: { ...prepared.trace, latencyMs },
        feedback: null,
      };

      conv.messages.push(assistantMessage);
      conv.updatedAt = new Date().toISOString();
      persistStore();

      recordSearchStat({
        userId: user.id,
        userRole: user.role,
        query: question,
        mode: "rag",
        resultCount: prepared.hits.length,
        latencyMs,
      });
      appendAuditLog({
        userId: user.id,
        userName: user.name,
        userRole: user.role,
        action: "RAG_QUERY",
        resourceType: "query",
        resourceName: finalCitations[0]?.documentTitle ?? "No Authorized Match",
        status: "ALLOWED",
        detail: insufficient
          ? `Insufficient authorized context refusal (${prepared.trace.authorizedDocCount}/${prepared.trace.totalDocCount} docs permitted).`
          : `Streamed grounded RAG response using ${finalCitations.length} citation(s).`,
      });

      sendEvent("done", {
        conversationId: conv.id,
        conversationTitle: conv.title,
        message: assistantMessage,
      });
      res.end();
    } catch (err) {
      sendEvent("error", { error: extractErrorMessage(err) });
      res.end();
    }
  });

  // Admin & Security routes
  app.get("/api/admin/users", requireAuth, requireAdmin, (_req, res) => {
    const store = getStore();
    res.json({ users: store.users.map(toSafeUser) });
  });

  app.patch("/api/admin/users/:id/role", requireAuth, requireAdmin, (req, res) => {
    const admin = req.authUser!;
    const store = getStore();
    const target = store.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    const newRole = req.body?.role as UserRole;
    const newDept = req.body?.department as Department | undefined;
    if (!VALID_ROLES.has(newRole)) {
      res.status(400).json({ error: "Invalid role specified." });
      return;
    }
    if (target.id === admin.id && newRole !== "admin") {
      res.status(400).json({ error: "You cannot demote your own active admin account." });
      return;
    }
    target.role = newRole;
    if (newDept && VALID_DEPARTMENTS.has(newDept) && newDept !== "All") {
      target.department = newDept;
    }
    persistStore();

    appendAuditLog({
      userId: admin.id,
      userName: admin.name,
      userRole: admin.role,
      action: "ROLE_UPDATE",
      resourceType: "permission",
      resourceId: target.id,
      resourceName: target.email,
      status: "ALLOWED",
      detail: `Updated user access role to "${newRole}" (${target.department}).`,
    });

    res.json({ user: toSafeUser(target) });
  });

  app.get("/api/admin/audit-logs", requireAuth, requireAdmin, (req, res) => {
    const store = getStore();
    const statusFilter = typeof req.query.status === "string" ? req.query.status : "ALL";
    const logs = store.auditLogs.filter((l) => statusFilter === "ALL" || l.status === statusFilter);
    res.json({ logs });
  });

  app.get("/api/admin/permission-matrix", requireAuth, requireAdmin, (_req, res) => {
    const store = getStore();
    res.json({
      documents: store.documents,
      users: store.users.map(toSafeUser),
    });
  });

  // Evaluation Suite (RAG metrics & RBAC leakage verification)
  app.get("/api/eval/latest", requireAuth, (_req, res) => {
    const store = getStore();
    res.json({ report: store.lastEvalReport });
  });

  app.post("/api/eval/run", requireAuth, async (req, res) => {
    try {
      const report = await runEvaluationSuite(req.authUser!);
      res.json({ report });
    } catch (err) {
      res.status(500).json({ error: extractErrorMessage(err) });
    }
  });

  // AIML Student Project Architecture Blueprint
  app.get("/api/blueprint", requireAuth, (_req, res) => {
    res.json(PROJECT_BLUEPRINT);
  });

  // Mount Vite middleware in dev, static dist in production
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`VaultIQ server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start VaultIQ server:", err);
  process.exit(1);
});
