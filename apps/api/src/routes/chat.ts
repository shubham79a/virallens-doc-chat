import type { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import {
  type RagDeps,
  generateGroundedAnswer as defaultGenerateGroundedAnswer,
} from '../services/rag.js';

const chatRequestSchema = z.object({
  message: z.string().trim().min(1, 'Message is required').max(4000),
  conversationId: z.string().trim().min(1).optional(),
  documentIds: z.array(z.string().trim().min(1)).max(50).optional(),
});

function sendSseEvent(res: Response, event: string, data: unknown): void {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function buildConversationTitle(message: string): string {
  const cleaned = message.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= 50) return cleaned;
  return `${cleaned.slice(0, 47).trimEnd()}...`;
}

export interface ChatRouterDeps {
  prisma?: typeof defaultPrisma;
  generateAnswer?: (
    params: {
      userId: string;
      message: string;
      documentIds?: string[];
      onToken: (text: string) => void;
    },
    deps?: RagDeps
  ) => Promise<{
    answer: string;
    citations: unknown[];
    abstained: boolean;
  }>;
}

export function createChatRouter(deps: ChatRouterDeps = {}) {
  const prisma = deps.prisma ?? defaultPrisma;
  const generateAnswer = deps.generateAnswer ?? defaultGenerateGroundedAnswer;

  const router = Router();
  router.use(requireAuth);

  // POST /api/chat - Stream grounded RAG response via SSE
  router.post('/', async (req, res) => {
    const userId = req.userId!;
    const parsed = chatRequestSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { message, conversationId, documentIds } = parsed.data;

    let activeConversationId: string;
    try {
      if (conversationId) {
        const existing = await prisma.conversation.findFirst({
          where: { id: conversationId, userId },
          select: { id: true },
        });
        if (!existing) {
          res.status(404).json({ error: 'Conversation not found' });
          return;
        }
        activeConversationId = existing.id;
      } else {
        const created = await prisma.conversation.create({
          data: {
            userId,
            title: buildConversationTitle(message),
          },
          select: { id: true },
        });
        activeConversationId = created.id;
      }

      await prisma.message.create({
        data: {
          conversationId: activeConversationId,
          role: 'USER',
          content: message,
        },
      });
    } catch (error) {
      console.error('Chat setup error:', error);
      res.status(500).json({ error: 'Failed to initialize chat' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    sendSseEvent(res, 'meta', { conversationId: activeConversationId });

    try {
      const result = await generateAnswer({
        userId,
        message,
        documentIds,
        onToken: (text) => {
          sendSseEvent(res, 'token', { text });
        },
      });

      sendSseEvent(res, 'citations', { citations: result.citations });

      const savedMessage = await prisma.message.create({
        data: {
          conversationId: activeConversationId,
          role: 'ASSISTANT',
          content: result.answer,
          citations: result.citations as Prisma.InputJsonValue,
        },
        select: { id: true },
      });

      sendSseEvent(res, 'done', { messageId: savedMessage.id });
    } catch (error) {
      const errMessage =
        error instanceof Error ? error.message : 'Failed to generate response';
      console.error('Chat streaming error:', error);
      sendSseEvent(res, 'error', { message: errMessage });
    } finally {
      res.end();
    }
  });

  return router;
}

export function createConversationsRouter(deps: { prisma?: typeof defaultPrisma } = {}) {
  const prisma = deps.prisma ?? defaultPrisma;
  const router = Router();
  router.use(requireAuth);

  // GET /api/conversations - List conversations for req.userId
  router.get('/', async (req, res) => {
    const userId = req.userId!;
    res.setHeader('Cache-Control', 'no-store');

    try {
      const conversations = await prisma.conversation.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          title: true,
          createdAt: true,
        },
      });

      res.status(200).json({ conversations });
    } catch (error) {
      console.error('List conversations error:', error);
      res.status(500).json({ error: 'Failed to list conversations' });
    }
  });

  // GET /api/conversations/:id - Get conversation + ordered messages scoped to req.userId
  router.get('/:id', async (req, res) => {
    const userId = req.userId!;
    const conversationId = String(req.params.id);
    res.setHeader('Cache-Control', 'no-store');

    try {
      const conversation = await prisma.conversation.findFirst({
        where: { id: conversationId, userId },
        include: {
          messages: {
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              role: true,
              content: true,
              citations: true,
              createdAt: true,
            },
          },
        },
      });

      if (!conversation) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
      }

      res.status(200).json({
        conversation: {
          id: conversation.id,
          title: conversation.title,
          createdAt: conversation.createdAt,
          messages: conversation.messages.map((m) => ({
            ...m,
            role: m.role.toLowerCase(),
          })),
        },
      });
    } catch (error) {
      console.error('Get conversation error:', error);
      res.status(500).json({ error: 'Failed to fetch conversation' });
    }
  });

  // DELETE /api/conversations/:id - Hard delete conversation scoped to req.userId
  router.delete('/:id', async (req, res) => {
    const userId = req.userId!;
    const conversationId = String(req.params.id);

    try {
      const deleted = await prisma.conversation.deleteMany({
        where: { id: conversationId, userId },
      });

      if (deleted.count === 0) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
      }

      res.status(200).json({ ok: true, id: conversationId });
    } catch (error) {
      console.error('Delete conversation error:', error);
      res.status(500).json({ error: 'Failed to delete conversation' });
    }
  });

  return router;
}

export const chatRouter = createChatRouter();
export const conversationsRouter = createConversationsRouter();
