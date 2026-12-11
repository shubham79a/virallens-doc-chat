import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { storageService } from './storage.js';

export interface DocumentChunkInput {
  pageNumber: number;
  chunkIndex: number;
  content: string;
}

export interface ChunkOptions {
  maxChunkChars?: number;
  overlapChars?: number;
}

interface MarkdownBlock {
  type: 'prose' | 'table';
  text: string;
  headerRow?: string;
  separatorRow?: string;
  dataRows?: string[];
}

const PAGE_MARKER_REGEX = /<!--\s*PAGE\s+(\d+)\s*-->/gi;
const TABLE_SEPARATOR_REGEX =
  /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*\|?)?\s*$/;

function isTableRowLine(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.length > 0 && trimmed.includes('|');
}

function parsePageBlocks(pageText: string): MarkdownBlock[] {
  const lines = pageText.split(/\r?\n/);
  const blocks: MarkdownBlock[] = [];
  let proseLines: string[] = [];
  let i = 0;

  const flushProse = () => {
    const joined = proseLines.join('\n').trim();
    if (joined.length > 0) {
      blocks.push({ type: 'prose', text: joined });
    }
    proseLines = [];
  };

  while (i < lines.length) {
    const current = lines[i];
    const next = i + 1 < lines.length ? lines[i + 1] : '';

    if (isTableRowLine(current) && TABLE_SEPARATOR_REGEX.test(next)) {
      flushProse();
      const headerRow = current.trimEnd();
      const separatorRow = next.trimEnd();
      const dataRows: string[] = [];
      i += 2;

      while (i < lines.length && isTableRowLine(lines[i])) {
        dataRows.push(lines[i].trimEnd());
        i += 1;
      }

      const fullTable = [headerRow, separatorRow, ...dataRows].join('\n');
      blocks.push({
        type: 'table',
        text: fullTable,
        headerRow,
        separatorRow,
        dataRows,
      });
      continue;
    }

    proseLines.push(current);
    i += 1;
  }

  flushProse();
  return blocks;
}

function splitProseWithOverlap(
  text: string,
  maxChunkChars: number,
  overlapChars: number
): string[] {
  if (text.length <= maxChunkChars) {
    return [text];
  }

  const pieces: string[] = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(start + maxChunkChars, text.length);

    if (end < text.length) {
      // Prefer breaking on paragraph, newline, or space
      const minBreak = start + Math.floor(maxChunkChars * 0.5);
      const paraBreak = text.lastIndexOf('\n\n', end);
      const lineBreak = text.lastIndexOf('\n', end);
      const spaceBreak = text.lastIndexOf(' ', end);

      if (paraBreak >= minBreak) {
        end = paraBreak;
      } else if (lineBreak >= minBreak) {
        end = lineBreak;
      } else if (spaceBreak >= minBreak) {
        end = spaceBreak;
      }
    }

    const slice = text.slice(start, end).trim();
    if (slice.length > 0) {
      pieces.push(slice);
    }

    if (end >= text.length) {
      break;
    }

    let nextStart = Math.max(end - overlapChars, start + 1);
    // Align overlap start to a word boundary if possible
    if (nextStart > start + 1 && nextStart < end) {
      const nextSpace = text.indexOf(' ', nextStart);
      if (nextSpace !== -1 && nextSpace < end) {
        nextStart = nextSpace + 1;
      }
    }
    start = nextStart;
  }

  return pieces;
}

export function chunkMarkdownByPage(
  markdown: string,
  options: ChunkOptions = {}
): DocumentChunkInput[] {
  const maxChunkChars = options.maxChunkChars ?? 900;
  const overlapChars = options.overlapChars ?? 150;

  const pageSections: Array<{ pageNumber: number; text: string }> = [];
  const matches = Array.from(markdown.matchAll(PAGE_MARKER_REGEX));

  if (matches.length === 0) {
    if (markdown.trim().length > 0) {
      pageSections.push({ pageNumber: 1, text: markdown });
    }
  } else {
    const firstIndex = matches[0].index ?? 0;
    const preamble = markdown.slice(0, firstIndex).trim();
    if (preamble.length > 0) {
      pageSections.push({ pageNumber: 1, text: preamble });
    }

    for (let idx = 0; idx < matches.length; idx++) {
      const match = matches[idx];
      const pageNumber = Number.parseInt(match[1], 10) || 1;
      const contentStart = (match.index ?? 0) + match[0].length;
      const contentEnd =
        idx + 1 < matches.length
          ? (matches[idx + 1].index ?? markdown.length)
          : markdown.length;
      const text = markdown.slice(contentStart, contentEnd).trim();
      if (text.length > 0) {
        pageSections.push({ pageNumber, text });
      }
    }
  }

  const chunks: DocumentChunkInput[] = [];
  let chunkIndex = 0;

  for (const section of pageSections) {
    const blocks = parsePageBlocks(section.text);
    let buffer = '';

    const flushBuffer = () => {
      const trimmed = buffer.trim();
      if (trimmed.length > 0) {
        chunks.push({
          pageNumber: section.pageNumber,
          chunkIndex,
          content: trimmed,
        });
        chunkIndex += 1;
      }
      buffer = '';
    };

    for (const block of blocks) {
      if (block.type === 'prose') {
        if (buffer.length > 0 && buffer.length + 2 + block.text.length <= maxChunkChars) {
          buffer = `${buffer}\n\n${block.text}`;
          continue;
        }

        if (buffer.length > 0) {
          flushBuffer();
        }

        const prosePieces = splitProseWithOverlap(
          block.text,
          maxChunkChars,
          overlapChars
        );

        for (let pIdx = 0; pIdx < prosePieces.length; pIdx++) {
          const piece = prosePieces[pIdx];
          if (pIdx < prosePieces.length - 1) {
            chunks.push({
              pageNumber: section.pageNumber,
              chunkIndex,
              content: piece,
            });
            chunkIndex += 1;
          } else {
            buffer = piece;
          }
        }
      } else {
        // Table block: never split mid-row; repeat header + separator on large tables
        const tableHeader = `${block.headerRow}\n${block.separatorRow}`;
        const fullTable = block.text;

        if (buffer.length > 0 && buffer.length + 2 + fullTable.length <= maxChunkChars) {
          buffer = `${buffer}\n\n${fullTable}`;
          continue;
        }

        if (buffer.length > 0) {
          flushBuffer();
        }

        if (fullTable.length <= maxChunkChars) {
          buffer = fullTable;
          continue;
        }

        // Split oversized table at row boundaries with repeated headers
        const dataRows = block.dataRows ?? [];
        let tableChunk = tableHeader;
        let hasRowsInChunk = false;

        for (const row of dataRows) {
          const candidate = `${tableChunk}\n${row}`;
          if (hasRowsInChunk && candidate.length > maxChunkChars) {
            chunks.push({
              pageNumber: section.pageNumber,
              chunkIndex,
              content: tableChunk,
            });
            chunkIndex += 1;
            tableChunk = `${tableHeader}\n${row}`;
            hasRowsInChunk = true;
          } else {
            tableChunk = candidate;
            hasRowsInChunk = true;
          }
        }

        if (tableChunk.trim().length > 0) {
          chunks.push({
            pageNumber: section.pageNumber,
            chunkIndex,
            content: tableChunk,
          });
          chunkIndex += 1;
        }
      }
    }

    flushBuffer();
  }

  return chunks;
}

function isRateLimitError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { status?: number; code?: number; message?: string };
  if (err.status === 429 || err.code === 429) return true;
  const msg = err.message ?? '';
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
}

async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 4,
  baseDelayMs = 1500
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (error) {
      if (!isRateLimitError(error) || attempt >= maxRetries) {
        throw error;
      }
      const jitter = Math.floor(Math.random() * 400);
      const delay = baseDelayMs * Math.pow(2, attempt) + jitter;
      await new Promise((resolve) => setTimeout(resolve, delay));
      attempt += 1;
    }
  }
}

function getGenAIClient(): GoogleGenAI {
  if (!env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured');
  }
  return new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
}

export async function transcribePdfToMarkdown(pdfBuffer: Buffer): Promise<string> {
  const ai = getGenAIClient();

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: 'application/pdf',
                data: pdfBuffer.toString('base64'),
              },
            },
            {
              text: [
                'Transcribe the entire PDF document into clean Markdown, page by page.',
                'Requirements:',
                '1. Insert an explicit marker `<!-- PAGE X -->` (where X is the 1-based page number) immediately before each page.',
                '2. Preserve every table as a valid GitHub-flavored Markdown table (`| col |` with a `| --- |` separator row). Never omit rows or summarize tables.',
                '3. Preserve headings, bullet lists, numbers, and prose faithfully.',
                '4. Output only the transcribed Markdown without any preamble or code fences.',
              ].join('\n'),
            },
          ],
        },
      ],
    })
  );

  const text = response.text?.trim();
  if (!text) {
    throw new Error('Gemini returned empty transcription for PDF');
  }
  return text;
}

export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const ai = getGenAIClient();
  const batchSize = 20;
  const allEmbeddings: number[][] = [];

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const response = await withRetry(() =>
      ai.models.embedContent({
        model: 'gemini-embedding-001',
        contents: batch,
        config: {
          outputDimensionality: 1536,
        },
      })
    );

    const vectors = response.embeddings ?? [];
    if (vectors.length !== batch.length) {
      throw new Error(
        `Expected ${batch.length} embeddings, received ${vectors.length}`
      );
    }

    for (const vec of vectors) {
      if (!vec.values || vec.values.length !== 1536) {
        throw new Error('Invalid embedding dimension received from Gemini');
      }
      allEmbeddings.push(vec.values);
    }
  }

  return allEmbeddings;
}

export async function generateSummaryAndQuestions(
  markdown: string
): Promise<{ summary: string; starterQuestions: string[] }> {
  const ai = getGenAIClient();
  const excerpt = markdown.slice(0, 24000);

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Analyze the following document markdown and return a concise 2-3 sentence summary and exactly 3 starter questions a user might ask about it.\n\nDocument:\n${excerpt}`,
            },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            starterQuestions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['summary', 'starterQuestions'],
        },
      },
    })
  );

  const raw = response.text?.trim() ?? '{}';
  const parsed = JSON.parse(raw) as {
    summary?: string;
    starterQuestions?: string[];
  };

  return {
    summary: parsed.summary?.trim() || 'Document processed and ready for questions.',
    starterQuestions: Array.isArray(parsed.starterQuestions)
      ? parsed.starterQuestions.slice(0, 3)
      : [],
  };
}

export async function processDocumentVersion(params: {
  userId: string;
  documentId: string;
  versionId: string;
  storageKey: string;
}): Promise<void> {
  const { userId, documentId, versionId, storageKey } = params;

  try {
    const pdfBuffer = await storageService.readFile(storageKey);
    const markdown = await transcribePdfToMarkdown(pdfBuffer);
    const chunks = chunkMarkdownByPage(markdown);

    if (chunks.length === 0) {
      throw new Error('No extractable text found in PDF');
    }

    const [embeddings, orientation] = await Promise.all([
      generateEmbeddings(chunks.map((c) => c.content)),
      generateSummaryAndQuestions(markdown),
    ]);

    const supersededVersions = await prisma.$transaction(async (tx) => {
      const priorVersions = await tx.documentVersion.findMany({
        where: {
          documentId,
          id: { not: versionId },
        },
        select: { id: true, storageKey: true },
      });

      if (priorVersions.length > 0) {
        await tx.documentVersion.updateMany({
          where: {
            documentId,
            id: { not: versionId },
          },
          data: { isActive: false },
        });

        await tx.documentChunk.deleteMany({
          where: {
            userId,
            documentId,
            versionId: { not: versionId },
          },
        });
      }

      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const vectorLiteral = `[${embeddings[i].join(',')}]`;
        const chunkId = crypto.randomUUID();

        await tx.$executeRaw`
          INSERT INTO "document_chunks" (
            "id", "user_id", "document_id", "version_id",
            "page_number", "chunk_index", "content",
            "embedding", "fts", "created_at"
          )
          VALUES (
            ${chunkId}, ${userId}, ${documentId}, ${versionId},
            ${chunk.pageNumber}, ${chunk.chunkIndex}, ${chunk.content},
            ${vectorLiteral}::vector, to_tsvector('english', ${chunk.content}), NOW()
          )
        `;
      }

      await tx.documentVersion.update({
        where: { id: versionId },
        data: {
          isActive: true,
          status: 'READY',
          errorMessage: null,
          summary: orientation.summary,
          starterQuestions: orientation.starterQuestions,
        },
      });

      return priorVersions;
    });

    // Clean up superseded raw files after transaction commits
    for (const prior of supersededVersions) {
      await storageService.deleteFile(prior.storageKey).catch((err) => {
        console.error(`Failed to delete superseded file ${prior.storageKey}:`, err);
      });
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Document processing failed';
    console.error(`Ingestion failed for version ${versionId}:`, error);

    await prisma.documentVersion
      .update({
        where: { id: versionId },
        data: {
          status: 'FAILED',
          isActive: false,
          errorMessage: message.slice(0, 1000),
        },
      })
      .catch((updateErr) => {
        console.error('Failed to mark version as FAILED:', updateErr);
      });
  }
}
