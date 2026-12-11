import { Prisma } from '@prisma/client';
import { prisma as defaultPrisma } from '../lib/prisma.js';
import { generateEmbeddings } from './ingestion.js';

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  versionNumber: number;
  pageNumber: number;
  chunkIndex: number;
  content: string;
  semanticScore: number;
  lexicalScore: number;
  hybridScore: number;
}

export interface RetrieveParams {
  userId: string;
  query: string;
  documentIds?: string[];
  topK?: number;
}

export interface RetrievalDeps {
  prisma?: typeof defaultPrisma;
  embedQuery?: (text: string) => Promise<number[]>;
}

interface RawChunkRow {
  chunk_id: string;
  document_id: string;
  document_title: string;
  version_number: number;
  page_number: number;
  chunk_index: number;
  content: string;
  semantic_score: number;
  lexical_score: number;
  hybrid_score: number;
}

export function buildHybridRetrievalSql(params: {
  userId: string;
  query: string;
  vectorLiteral: string;
  documentIds?: string[];
  topK: number;
}): Prisma.Sql {
  const { userId, query, vectorLiteral, documentIds, topK } = params;

  const docFilter =
    documentIds && documentIds.length > 0
      ? Prisma.sql`AND c."document_id" = ANY(${documentIds}::text[])`
      : Prisma.empty;

  return Prisma.sql`
    SELECT
      c."id" AS chunk_id,
      c."document_id" AS document_id,
      d."title" AS document_title,
      v."version_number" AS version_number,
      c."page_number" AS page_number,
      c."chunk_index" AS chunk_index,
      c."content" AS content,
      (1 - (c."embedding" <=> ${vectorLiteral}::vector))::float8 AS semantic_score,
      COALESCE(ts_rank_cd(c."fts", plainto_tsquery('english', ${query})), 0)::float8 AS lexical_score,
      (
        0.75 * GREATEST(0, 1 - (c."embedding" <=> ${vectorLiteral}::vector)) +
        0.25 * LEAST(1.0, COALESCE(ts_rank_cd(c."fts", plainto_tsquery('english', ${query})), 0))
      )::float8 AS hybrid_score
    FROM "document_chunks" c
    INNER JOIN "document_versions" v ON v."id" = c."version_id"
    INNER JOIN "documents" d ON d."id" = c."document_id"
    WHERE c."user_id" = ${userId}
      AND v."is_active" = true
      AND v."status" = 'READY'::"DocumentStatus"
      AND c."embedding" IS NOT NULL
      ${docFilter}
    ORDER BY hybrid_score DESC, semantic_score DESC
    LIMIT ${topK}
  `;
}

async function defaultEmbedQuery(text: string): Promise<number[]> {
  const [embedding] = await generateEmbeddings([text]);
  return embedding;
}

export async function retrieveRelevantChunks(
  params: RetrieveParams,
  deps: RetrievalDeps = {}
): Promise<RetrievedChunk[]> {
  const prisma = deps.prisma ?? defaultPrisma;
  const embedQuery = deps.embedQuery ?? defaultEmbedQuery;
  const topK = params.topK ?? 8;

  const trimmedQuery = params.query.trim();
  if (!trimmedQuery) {
    return [];
  }

  const queryEmbedding = await embedQuery(trimmedQuery);
  const vectorLiteral = `[${queryEmbedding.join(',')}]`;

  const sql = buildHybridRetrievalSql({
    userId: params.userId,
    query: trimmedQuery,
    vectorLiteral,
    documentIds: params.documentIds,
    topK,
  });

  const rows = await prisma.$queryRaw<RawChunkRow[]>(sql);

  return rows.map((row) => ({
    chunkId: row.chunk_id,
    documentId: row.document_id,
    documentTitle: row.document_title,
    versionNumber: Number(row.version_number),
    pageNumber: Number(row.page_number),
    chunkIndex: Number(row.chunk_index),
    content: row.content,
    semanticScore: Number(row.semantic_score),
    lexicalScore: Number(row.lexical_score),
    hybridScore: Number(row.hybrid_score),
  }));
}
