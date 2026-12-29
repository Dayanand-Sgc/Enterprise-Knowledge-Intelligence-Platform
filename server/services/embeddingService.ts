import { GEMINI_EMBEDDING_MODEL, getGeminiClient } from "../config.ts";

const LOCAL_DIM = 192;

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has", "have",
  "in", "is", "it", "of", "on", "or", "that", "the", "this", "to", "was", "were",
  "will", "with", "what", "which", "who", "how", "when", "where", "why", "can",
  "should", "would", "could", "our", "your", "their", "we", "you", "they",
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((t) => t.replace(/^-+|-+$/g, ""))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function hashString(input: string, seed = 0): number {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

/**
 * Deterministic hashed feature vector (word unigrams + bigrams + char 4-grams).
 * Provides reliable dense cosine fallback when remote embedding quota is unavailable.
 */
export function buildLocalFeatureEmbedding(text: string): number[] {
  const vec = new Float64Array(LOCAL_DIM);
  const tokens = tokenize(text);
  if (tokens.length === 0) return Array.from(vec);

  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    const idx = hashString(t, 11) % LOCAL_DIM;
    const sign = hashString(t, 29) % 2 === 0 ? 1 : -1;
    vec[idx] += sign * 1.4;

    if (i < tokens.length - 1) {
      const bigram = `${t}_${tokens[i + 1]}`;
      const bIdx = hashString(bigram, 53) % LOCAL_DIM;
      const bSign = hashString(bigram, 71) % 2 === 0 ? 1 : -1;
      vec[bIdx] += bSign * 0.9;
    }

    if (t.length >= 4) {
      for (let c = 0; c <= t.length - 4; c += 2) {
        const gram = t.slice(c, c + 4);
        const gIdx = hashString(gram, 97) % LOCAL_DIM;
        vec[gIdx] += 0.25;
      }
    }
  }

  let norm = 0;
  for (let i = 0; i < LOCAL_DIM; i += 1) {
    norm += vec[i] * vec[i];
  }
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < LOCAL_DIM; i += 1) {
      vec[i] = Number((vec[i] / norm).toFixed(6));
    }
  }
  return Array.from(vec);
}

export async function generateEmbedding(text: string): Promise<{
  vector: number[];
  source: "gemini-embedding-2" | "hybrid-lexical";
}> {
  const ai = getGeminiClient();
  if (ai) {
    try {
      const res = await ai.models.embedContent({
        model: GEMINI_EMBEDDING_MODEL,
        contents: [text.slice(0, 6000)],
      });
      const values = res.embeddings?.[0]?.values;
      if (Array.isArray(values) && values.length > 0) {
        return { vector: values, source: "gemini-embedding-2" };
      }
    } catch {
      // Gracefully fall back to local feature vector if embedding API fails or times out
    }
  }
  return { vector: buildLocalFeatureEmbedding(text), source: "hybrid-lexical" };
}

export async function generateEmbeddingsBatch(texts: string[]): Promise<{
  vectors: number[][];
  source: "gemini-embedding-2" | "hybrid-lexical";
}> {
  const ai = getGeminiClient();
  if (ai && texts.length > 0) {
    try {
      const vectors: number[][] = [];
      const batchSize = 12;
      for (let i = 0; i < texts.length; i += batchSize) {
        const batch = texts.slice(i, i + batchSize).map((t) => t.slice(0, 5000));
        const res = await ai.models.embedContent({
          model: GEMINI_EMBEDDING_MODEL,
          contents: batch,
        });
        if (!res.embeddings || res.embeddings.length !== batch.length) {
          throw new Error("Unexpected embedding batch shape");
        }
        for (const emb of res.embeddings) {
          if (!emb.values || emb.values.length === 0) throw new Error("Empty embedding vector");
          vectors.push(emb.values);
        }
      }
      return { vectors, source: "gemini-embedding-2" };
    } catch {
      // Fall back to deterministic feature vectors if remote embedding endpoint unavailable
    }
  }
  return {
    vectors: texts.map((t) => buildLocalFeatureEmbedding(t)),
    source: "hybrid-lexical",
  };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a || !b || a.length === 0 || b.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}
