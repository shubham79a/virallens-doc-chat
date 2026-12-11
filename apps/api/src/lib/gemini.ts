import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';

const TRANSIENT_STATUS_CODES = new Set([429, 500, 502, 503, 504]);
const FALLBACK_STATUS_CODES = new Set([404, 503]);

export function getGenAIClient(): GoogleGenAI {
  if (!env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured');
  }
  return new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
}

function getErrorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const err = error as { status?: number; code?: number };
  if (typeof err.status === 'number') return err.status;
  if (typeof err.code === 'number') return err.code;
  return undefined;
}

export function isTransientGeminiError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const status = getErrorStatus(error);
  if (status !== undefined && TRANSIENT_STATUS_CODES.has(status)) {
    return true;
  }

  const msg = String((error as { message?: string }).message ?? '');
  return (
    msg.includes('UNAVAILABLE') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    /\b(429|500|502|503|504)\b/.test(msg)
  );
}

export function isFallbackEligibleError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const status = getErrorStatus(error);
  if (status !== undefined && FALLBACK_STATUS_CODES.has(status)) {
    return true;
  }

  const msg = String((error as { message?: string }).message ?? '');
  return (
    msg.includes('UNAVAILABLE') ||
    msg.includes('NOT_FOUND') ||
    /\b(404|503)\b/.test(msg)
  );
}

export async function withGeminiRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 4,
  baseDelayMs = 1500
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (error) {
      if (!isTransientGeminiError(error) || attempt >= maxRetries) {
        throw error;
      }
      const jitter = Math.floor(Math.random() * 400);
      const delay = baseDelayMs * Math.pow(2, attempt) + jitter;
      await new Promise((resolve) => setTimeout(resolve, delay));
      attempt += 1;
    }
  }
}

export async function withModelFallback<T>(
  fn: (model: string) => Promise<T>,
  primaryModel: string = env.GEMINI_MODEL,
  fallbackModel: string = env.GEMINI_FALLBACK_MODEL
): Promise<T> {
  try {
    return await withGeminiRetry(() => fn(primaryModel));
  } catch (error) {
    if (
      fallbackModel &&
      fallbackModel !== primaryModel &&
      isFallbackEligibleError(error)
    ) {
      return await fn(fallbackModel);
    }
    throw error;
  }
}

export function formatGeminiErrorMessage(
  error: unknown,
  fallback = 'Document processing failed'
): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : fallback;

  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  // Extract clean message if raw is a JSON payload (e.g. {"error":{"code":503,"message":"..."}})
  const jsonStart = trimmed.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(trimmed.slice(jsonStart)) as {
        message?: unknown;
        error?: { message?: unknown };
      };
      if (typeof parsed.error?.message === 'string' && parsed.error.message.trim()) {
        return parsed.error.message.trim();
      }
      if (typeof parsed.message === 'string' && parsed.message.trim()) {
        return parsed.message.trim();
      }
    } catch {
      // Not valid JSON, fall through to raw message
    }
  }

  return trimmed;
}
