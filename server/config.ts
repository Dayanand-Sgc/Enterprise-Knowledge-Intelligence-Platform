import crypto from "crypto";
import path from "path";
import { GoogleGenAI } from "@google/genai";

export const PORT = Number(process.env.PORT || 3000);
export const DATA_DIR = path.resolve(process.cwd(), "data");
export const UPLOAD_DIR = path.resolve(DATA_DIR, "uploads");
export const STORE_FILE = path.resolve(DATA_DIR, "vaultiq_store.json");

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const ALLOWED_EXTENSIONS = new Set([".pdf", ".docx", ".txt", ".csv", ".md", ".json"]);

export const DEFAULT_CHUNK_SIZE = 720;
export const DEFAULT_CHUNK_OVERLAP = 140;

export const INSUFFICIENT_CONTEXT_MESSAGE =
  "I could not find sufficient information in the documents you are authorized to access.";

export const JWT_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
    ? process.env.JWT_SECRET.trim()
    : crypto.randomBytes(32).toString("hex");

export const GEMINI_MODEL = "gemini-helium";
export const GEMINI_EMBEDDING_MODEL = "gemini-embedding-2";

let cachedAi: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY" || apiKey.trim().length === 0) {
    return null;
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey: apiKey.trim(),
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return cachedAi;
}
