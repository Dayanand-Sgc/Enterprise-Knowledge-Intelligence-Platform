import { buildLocalFeatureEmbedding, cosineSimilarity, generateEmbedding, tokenize } from "./embeddingService.ts";
import type { DocumentChunk, RetrievalHit, RetrievalTrace } from "../types.ts";

interface SearchParams {
  query: string;
  allChunks: DocumentChunk[];
  authorizedDocIds: Set<string>;
  totalDocCount: number;
  mode?: "hybrid" | "semantic" | "keyword";
  topK?: number;
  minScore?: number;
}

function computeBm25Scores(queryTokens: string[], chunks: DocumentChunk[]): number[] {
  if (queryTokens.length === 0 || chunks.length === 0) {
    return chunks.map(() => 0);
  }
  const docTokensList = chunks.map((c) => tokenize(`${c.documentTitle} ${c.sectionTitle} ${c.text}`));
  const avgDocLen =
    docTokensList.reduce((acc, tokens) => acc + tokens.length, 0) / Math.max(1, docTokensList.length);

  const df = new Map<string, number>();
  for (const term of new Set(queryTokens)) {
    let count = 0;
    for (const dt of docTokensList) {
      if (dt.includes(term)) count += 1;
    }
    df.set(term, count);
  }

  const k1 = 1.5;
  const b = 0.75;
  const N = chunks.length;

  return docTokensList.map((dt) => {
    const tfMap = new Map<string, number>();
    for (const t of dt) {
      tfMap.set(t, (tfMap.get(t) ?? 0) + 1);
    }
    let score = 0;
    for (const qTerm of queryTokens) {
      const freq = tfMap.get(qTerm) ?? 0;
      if (freq === 0) continue;
      const docFreq = df.get(qTerm) ?? 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      const denom = freq + k1 * (1 - b + b * (dt.length / Math.max(1, avgDocLen)));
      score += idf * ((freq * (k1 + 1)) / denom);
    }
    return score;
  });
}

function normalizeScores(scores: number[]): number[] {
  const maxVal = Math.max(...scores, 0);
  if (maxVal <= 0) return scores.map(() => 0);
  return scores.map((s) => Math.max(0, s / maxVal));
}

/**
 * Permission-aware vector + BM25 hybrid retrieval with Reciprocal Rank Fusion (RRF).
 *
 * SECURITY INVARIANT:
 * Filtering by `authorizedDocIds` occurs BEFORE any embedding similarity scoring,
 * BM25 computation, ranking, or excerpt generation. Unauthorized document chunks
 * can never enter the candidate pool or influence scores.
 */
export async function searchAuthorizedChunks(params: SearchParams): Promise<{
  hits: RetrievalHit[];
  trace: RetrievalTrace;
}> {
  const startedAt = performance.now();
  const mode = params.mode ?? "hybrid";
  const topK = Math.max(1, Math.min(12, params.topK ?? 5));
  const query = params.query.trim();

  // STRICT PRE-LLM AUTHORIZATION FILTER
  const candidateChunks = params.allChunks.filter((chunk) =>
    params.authorizedDocIds.has(chunk.documentId)
  );
  const deniedDocCount = Math.max(0, params.totalDocCount - params.authorizedDocIds.size);

  if (!query || candidateChunks.length === 0) {
    return {
      hits: [],
      trace: {
        query,
        mode,
        totalChunksInIndex: params.allChunks.length,
        authorizedDocCount: params.authorizedDocIds.size,
        totalDocCount: params.totalDocCount,
        candidateChunkCount: candidateChunks.length,
        returnedChunkCount: 0,
        deniedDocTitlesRedactedCount: deniedDocCount,
        embeddingSource: "hybrid-lexical",
        latencyMs: Math.round(performance.now() - startedAt),
        injectionWarnings: 0,
      },
    };
  }

  // Generate query embedding (Gemini embedding-2 if chunks use it, otherwise local vector)
  const hasGeminiVectors = candidateChunks.some((c) => c.embeddingSource === "gemini-embedding-2");
  let queryVec: number[];
  let embeddingSource: "gemini-embedding-2" | "hybrid-lexical" = "hybrid-lexical";
  if (hasGeminiVectors) {
    const emb = await generateEmbedding(query);
    queryVec = emb.vector;
    embeddingSource = emb.source;
  } else {
    queryVec = buildLocalFeatureEmbedding(query);
  }
  const localQueryVec = buildLocalFeatureEmbedding(query);

  // 1. Dense cosine similarity on authorized candidates only
  const rawSemanticScores = candidateChunks.map((chunk) => {
    if (chunk.embeddingSource === "gemini-embedding-2" && embeddingSource === "gemini-embedding-2") {
      return Math.max(0, cosineSimilarity(queryVec, chunk.embedding));
    }
    const localChunkVec =
      chunk.embedding.length === localQueryVec.length
        ? chunk.embedding
        : buildLocalFeatureEmbedding(`${chunk.documentTitle} ${chunk.text}`);
    return Math.max(0, cosineSimilarity(localQueryVec, localChunkVec));
  });

  // 2. BM25 lexical scores on authorized candidates only
  const queryTokens = tokenize(query);
  const rawBm25Scores = computeBm25Scores(queryTokens, candidateChunks);
  const normBm25Scores = normalizeScores(rawBm25Scores);
  const normSemanticScores = normalizeScores(rawSemanticScores);

  // 3. Reciprocal Rank Fusion (RRF)
  const semRanked = candidateChunks
    .map((_, idx) => ({ idx, score: rawSemanticScores[idx] }))
    .sort((a, b) => b.score - a.score);
  const bm25Ranked = candidateChunks
    .map((_, idx) => ({ idx, score: rawBm25Scores[idx] }))
    .sort((a, b) => b.score - a.score);

  const semRankMap = new Map<number, number>();
  semRanked.forEach((item, rank) => semRankMap.set(item.idx, rank + 1));
  const bm25RankMap = new Map<number, number>();
  bm25Ranked.forEach((item, rank) => bm25RankMap.set(item.idx, rank + 1));

  const rrfK = 60;
  const scored = candidateChunks.map((chunk, idx) => {
    const sRank = semRankMap.get(idx) ?? candidateChunks.length;
    const bRank = bm25RankMap.get(idx) ?? candidateChunks.length;
    const rrfScore = 1 / (rrfK + sRank) + 1 / (rrfK + bRank);

    // Lightweight phrase & title rerank boost
    const lowerText = `${chunk.documentTitle} ${chunk.sectionTitle} ${chunk.text}`.toLowerCase();
    const qLower = query.toLowerCase();
    const phraseBoost = qLower.length >= 5 && lowerText.includes(qLower) ? 0.14 : 0;

    let finalScore = 0;
    if (mode === "semantic") {
      finalScore = Math.min(0.99, rawSemanticScores[idx] * 0.8 + normSemanticScores[idx] * 0.2 + phraseBoost * 0.5);
    } else if (mode === "keyword") {
      finalScore = Math.min(0.99, normBm25Scores[idx] + phraseBoost * 0.5);
    } else {
      // Hybrid weighted fusion + rerank boost
      const weighted = rawSemanticScores[idx] * 0.42 + normBm25Scores[idx] * 0.46 + (rrfScore * 30) * 0.12;
      finalScore = Math.min(0.99, weighted + phraseBoost);
    }

    return {
      chunk,
      semanticScore: Number(Math.max(0, Math.min(1, rawSemanticScores[idx])).toFixed(3)),
      bm25Score: Number(Math.max(0, Math.min(1, normBm25Scores[idx])).toFixed(3)),
      rrfScore: Number(rrfScore.toFixed(4)),
      finalScore: Number(Math.max(0, Math.min(1, finalScore)).toFixed(3)),
    };
  });

  // Strict noise suppression: drop zero-overlap weak candidates when minScore specified
  const minScore = params.minScore ?? (mode === "keyword" ? 0.05 : 0.18);
  const filtered = scored
    .filter((entry) => {
      if (mode === "keyword") return entry.bm25Score > 0;
      if (mode === "semantic") return entry.semanticScore >= minScore;
      // In hybrid mode require either meaningful semantic similarity or actual keyword hit
      return entry.finalScore >= minScore && (entry.bm25Score >= 0.12 || entry.semanticScore >= 0.28);
    })
    .sort((a, b) => b.finalScore - a.finalScore)
    .slice(0, topK);

  const hits: RetrievalHit[] = filtered.map((entry) => ({
    chunkId: entry.chunk.id,
    documentId: entry.chunk.documentId,
    documentTitle: entry.chunk.documentTitle,
    fileName: entry.chunk.fileName,
    department: entry.chunk.department,
    sensitivity: entry.chunk.sensitivity,
    pageNumber: entry.chunk.pageNumber,
    sectionTitle: entry.chunk.sectionTitle,
    excerpt: entry.chunk.text,
    semanticScore: entry.semanticScore,
    bm25Score: entry.bm25Score,
    rrfScore: entry.rrfScore,
    finalScore: entry.finalScore,
    hasInjectionPattern: entry.chunk.hasInjectionPattern,
  }));

  const injectionWarnings = hits.filter((h) => h.hasInjectionPattern).length;

  return {
    hits,
    trace: {
      query,
      mode,
      totalChunksInIndex: params.allChunks.length,
      authorizedDocCount: params.authorizedDocIds.size,
      totalDocCount: params.totalDocCount,
      candidateChunkCount: candidateChunks.length,
      returnedChunkCount: hits.length,
      deniedDocTitlesRedactedCount: deniedDocCount,
      embeddingSource,
      latencyMs: Math.round(performance.now() - startedAt),
      injectionWarnings,
    },
  };
}
