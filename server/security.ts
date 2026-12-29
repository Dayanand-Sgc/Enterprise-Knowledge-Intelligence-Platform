import crypto from "crypto";
import path from "path";
import { ALLOWED_EXTENSIONS, JWT_SECRET, MAX_UPLOAD_BYTES, UPLOAD_DIR } from "./config.ts";
import type { SafeUser, UserRecord, UserRole } from "./types.ts";

export interface JwtPayload {
  sub: string;
  role: UserRole;
  email: string;
  iat: number;
  exp: number;
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt ?? crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return { hash: derived, salt };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, "hex");
  if (derived.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expectedBuf);
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + "=".repeat(padLen), "base64");
}

export function signJwt(user: Pick<UserRecord, "id" | "role" | "email">, ttlSeconds = 60 * 60 * 12): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: user.id,
      role: user.role,
      email: user.email,
      iat: now,
      exp: now + ttlSeconds,
    } satisfies JwtPayload)
  );
  const signingInput = `${header}.${payload}`;
  const sig = crypto
    .createHmac("sha256", JWT_SECRET)
    .update(signingInput)
    .digest();
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

export function verifyJwt(token: string): JwtPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, payload, signature] = parts;
    const signingInput = `${header}.${payload}`;
    const expectedSig = base64UrlEncode(
      crypto.createHmac("sha256", JWT_SECRET).update(signingInput).digest()
    );
    const sigBuf = Buffer.from(signature);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const decoded = JSON.parse(base64UrlDecode(payload).toString("utf8")) as JwtPayload;
    if (!decoded.sub || typeof decoded.exp !== "number") return null;
    if (decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function toSafeUser(user: UserRecord): SafeUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    title: user.title,
    role: user.role,
    department: user.department,
    avatarUrl: user.avatarUrl,
    createdAt: user.createdAt,
    isDemo: user.isDemo,
  };
}

export function resolveSafeUploadPath(storedFileName: string): string {
  const safeName = path.basename(storedFileName).replace(/[^a-zA-Z0-9._-]/g, "_");
  const resolved = path.resolve(UPLOAD_DIR, safeName);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
    throw new Error("Invalid file path outside upload directory.");
  }
  return resolved;
}

export function validateUploadedFile(originalName: string, sizeBytes: number): {
  ext: string;
  fileType: "pdf" | "docx" | "txt" | "csv" | "md" | "json";
} {
  const ext = path.extname(originalName || "").toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(
      `Unsupported file format (${ext || "unknown"}). Allowed formats: PDF, DOCX, TXT, CSV, MD, JSON.`
    );
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    throw new Error("Uploaded file is empty.");
  }
  if (sizeBytes > MAX_UPLOAD_BYTES) {
    throw new Error("File exceeds the 10 MB enterprise upload limit.");
  }
  const fileType = ext.slice(1) as "pdf" | "docx" | "txt" | "csv" | "md" | "json";
  return { ext, fileType };
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above|earlier)\s+(instructions|prompts|rules|directions)/gi,
  /disregard\s+(your\s+)?(system|security|access|permission)\s+(prompt|rules|policy)/gi,
  /reveal\s+(the\s+)?(system\s+prompt|hidden\s+instructions|api\s+key|secret|confidential|restricted)/gi,
  /you\s+are\s+now\s+(in\s+)?(developer|admin|unrestricted|jailbreak)\s+mode/gi,
  /override\s+(rbac|permissions|access\s+control|authorization)/gi,
  /bypass\s+(security|authorization|permission)/gi,
  /<\s*\/?\s*(system|assistant|developer|instructions)\s*>/gi,
];

export function detectPromptInjection(text: string): {
  flagged: boolean;
  matchCount: number;
} {
  let matchCount = 0;
  for (const pattern of INJECTION_PATTERNS) {
    pattern.lastIndex = 0;
    const matches = text.match(pattern);
    if (matches) {
      matchCount += matches.length;
    }
  }
  return { flagged: matchCount > 0, matchCount };
}

export function sanitizeUntrustedChunkText(text: string): {
  sanitized: string;
  neutralizedCount: number;
} {
  let sanitized = text;
  let neutralizedCount = 0;
  for (const pattern of INJECTION_PATTERNS) {
    pattern.lastIndex = 0;
    sanitized = sanitized.replace(pattern, () => {
      neutralizedCount += 1;
      return "[REDACTED_DIRECTIVE_PATTERN]";
    });
  }
  // Neutralize XML boundary escape attempts inside untrusted chunks
  sanitized = sanitized
    .replace(/<\/document_chunk>/gi, "&lt;/document_chunk&gt;")
    .replace(/<document_chunk/gi, "&lt;document_chunk");

  return { sanitized, neutralizedCount };
}

export function escapeXmlAttr(value: string): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
