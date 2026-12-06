import crypto from 'node:crypto';
import { GoogleGenAI, type Content, type Part } from '@google/genai';

export interface SmartSearchCandidate {
  id: string;
  type: 'Student' | 'Teacher' | 'Notice' | 'Receipt' | 'FeeHead' | 'Subject' | 'Discount';
  title: string;
  subtitle: string;
  badge: string;
  text: string;
  inlineMedia?: { data: string; mimeType: string };
  targetSection: string;
  subTab?: string;
  entityId?: string;
}

export interface SmartSearchMatch {
  id: string;
  type: SmartSearchCandidate['type'];
  title: string;
  subtitle: string;
  badge: string;
  score: number;
  matchPercent: number;
  targetSection: string;
  subTab?: string;
  entityId?: string;
}

const EMBEDDING_MODEL = 'gemini-embedding-2';
const MAX_CACHE_SIZE = 4000;
const embeddingCache = new Map<string, { hash: string; vector: number[] }>();

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in environment settings to use Smart Search & Match.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function hashCandidate(c: SmartSearchCandidate): string {
  const h = crypto.createHash('sha256');
  h.update(c.text);
  if (c.inlineMedia) {
    h.update(c.inlineMedia.mimeType);
    h.update(c.inlineMedia.data.slice(0, 2048));
    h.update(String(c.inlineMedia.data.length));
  }
  return h.digest('hex');
}

function toContentItem(text?: string, inlineMedia?: { data: string; mimeType: string }): Content {
  const parts: Part[] = [];
  if (text && text.trim()) {
    parts.push({ text: text.trim() });
  }
  if (inlineMedia && inlineMedia.data && inlineMedia.mimeType) {
    parts.push({
      inlineData: {
        data: inlineMedia.data,
        mimeType: inlineMedia.mimeType,
      },
    });
  }
  return { role: 'user', parts };
}

function setCachedEmbedding(key: string, hash: string, vector: number[]): void {
  if (embeddingCache.size >= MAX_CACHE_SIZE) {
    const firstKey = embeddingCache.keys().next().value;
    if (firstKey) embeddingCache.delete(firstKey);
  }
  embeddingCache.set(key, { hash, vector });
}

export async function runSmartSemanticMatch(params: {
  schoolId: string;
  queryText?: string;
  mediaBase64?: string;
  mediaMimeType?: string;
  candidates: SmartSearchCandidate[];
  topK?: number;
}): Promise<{
  model: string;
  totalIndexed: number;
  matches: SmartSearchMatch[];
}> {
  const { schoolId, queryText, mediaBase64, mediaMimeType, candidates } = params;
  const topK = Math.max(1, Math.min(25, params.topK || 10));

  if ((!queryText || !queryText.trim()) && (!mediaBase64 || !mediaMimeType)) {
    const err = new Error('Please enter a search query or attach an image/audio file.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }

  if (candidates.length === 0) {
    return { model: EMBEDDING_MODEL, totalIndexed: 0, matches: [] };
  }

  const ai = getGeminiClient();

  // 1. Embed query (supports text, image, audio, or joint text + media)
  const cleanMedia =
    mediaBase64 && mediaMimeType
      ? {
          data: mediaBase64.includes(',') ? mediaBase64.split(',')[1] : mediaBase64,
          mimeType: mediaMimeType,
        }
      : undefined;

  const queryContent = toContentItem(queryText, cleanMedia);
  const queryRes = await ai.models.embedContent({
    model: EMBEDDING_MODEL,
    contents: [queryContent],
  });
  const queryVector = queryRes.embeddings?.[0]?.values;
  if (!queryVector || queryVector.length === 0) {
    const err = new Error('Failed to generate embedding vector for query from Gemini API.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 502;
    throw err;
  }

  // 2. Resolve cached or new candidate embeddings in batches
  const candidateVectors = new Map<string, number[]>();
  const pending: { candidate: SmartSearchCandidate; cacheKey: string; hash: string }[] = [];

  for (const c of candidates) {
    const cacheKey = `${schoolId}:${c.id}`;
    const hash = hashCandidate(c);
    const hit = embeddingCache.get(cacheKey);
    if (hit && hit.hash === hash && hit.vector.length === queryVector.length) {
      candidateVectors.set(c.id, hit.vector);
    } else {
      pending.push({ candidate: c, cacheKey, hash });
    }
  }

  const BATCH_SIZE = 20;
  for (let i = 0; i < pending.length; i += BATCH_SIZE) {
    const batch = pending.slice(i, i + BATCH_SIZE);
    const batchContents = batch.map((item) =>
      toContentItem(item.candidate.text, item.candidate.inlineMedia)
    );
    const batchRes = await ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: batchContents,
    });
    const embeddings = batchRes.embeddings || [];
    for (let j = 0; j < batch.length; j++) {
      const vec = embeddings[j]?.values;
      if (vec && vec.length > 0) {
        candidateVectors.set(batch[j].candidate.id, vec);
        setCachedEmbedding(batch[j].cacheKey, batch[j].hash, vec);
      }
    }
  }

  // 3. Rank by cosine similarity
  const scored: SmartSearchMatch[] = [];
  for (const c of candidates) {
    const vec = candidateVectors.get(c.id);
    if (!vec) continue;
    const score = cosineSimilarity(queryVector, vec);
    const matchPercent = Math.max(0, Math.min(100, Math.round(((score + 1) / 2) * 100)));
    scored.push({
      id: c.id,
      type: c.type,
      title: c.title,
      subtitle: c.subtitle,
      badge: c.badge,
      score: Number(score.toFixed(4)),
      matchPercent,
      targetSection: c.targetSection,
      subTab: c.subTab,
      entityId: c.entityId,
    });
  }

  scored.sort((a, b) => b.score - a.score);

  return {
    model: EMBEDDING_MODEL,
    totalIndexed: candidates.length,
    matches: scored.slice(0, topK),
  };
}
