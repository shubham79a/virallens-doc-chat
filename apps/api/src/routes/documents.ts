import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';
import multer from 'multer';
import { prisma as defaultPrisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { processDocumentVersion as defaultProcessDocumentVersion } from '../services/ingestion.js';
import {
  type StorageService,
  storageService as defaultStorageService,
} from '../services/storage.js';

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const isPdfMime = file.mimetype === 'application/pdf';
    const isPdfExt = path.extname(file.originalname).toLowerCase() === '.pdf';
    if (!isPdfMime && !isPdfExt) {
      cb(new Error('Only PDF files are allowed'));
      return;
    }
    if (file.mimetype !== 'application/pdf') {
      cb(new Error('Invalid MIME type: expected application/pdf'));
      return;
    }
    cb(null, true);
  },
});

function handlePdfUpload(req: Request, res: Response, next: NextFunction): void {
  upload.single('file')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'PDF file exceeds 25 MB limit' });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }

    const message = err instanceof Error ? err.message : 'File upload failed';
    res.status(400).json({ error: message });
  });
}

export interface DocumentsRouterDeps {
  prisma?: typeof defaultPrisma;
  storage?: StorageService;
  ingestVersion?: typeof defaultProcessDocumentVersion;
}

export function createDocumentsRouter(deps: DocumentsRouterDeps = {}) {
  const prisma = deps.prisma ?? defaultPrisma;
  const storage = deps.storage ?? defaultStorageService;
  const ingestVersion = deps.ingestVersion ?? defaultProcessDocumentVersion;

  const router = Router();
  router.use(requireAuth);

  // POST /api/documents - Upload a new PDF document (version 1)
  router.post('/', handlePdfUpload, async (req, res) => {
    const userId = req.userId!;
    const file = req.file;

    if (!file) {
      res.status(400).json({ error: 'PDF file is required (field name: file)' });
      return;
    }

    const rawTitle =
      typeof req.body?.title === 'string' && req.body.title.trim().length > 0
        ? req.body.title.trim()
        : path.basename(file.originalname, path.extname(file.originalname)) ||
          'Untitled Document';

    let storageKey: string | null = null;

    try {
      storageKey = await storage.saveFile(userId, file.originalname, file.buffer);

      const created = await prisma.$transaction(async (tx) => {
        const doc = await tx.document.create({
          data: {
            userId,
            title: rawTitle.slice(0, 200),
          },
        });

        const version = await tx.documentVersion.create({
          data: {
            documentId: doc.id,
            versionNumber: 1,
            isActive: true,
            status: 'PROCESSING',
            storageKey: storageKey!,
          },
        });

        return { document: doc, version };
      });

      void ingestVersion({
        userId,
        documentId: created.document.id,
        versionId: created.version.id,
        storageKey,
      });

      res.status(202).json({
        document: {
          id: created.document.id,
          title: created.document.title,
          createdAt: created.document.createdAt,
          updatedAt: created.document.updatedAt,
          activeVersion: {
            id: created.version.id,
            versionNumber: created.version.versionNumber,
            isActive: created.version.isActive,
            status: created.version.status,
            summary: created.version.summary,
            starterQuestions: created.version.starterQuestions,
            createdAt: created.version.createdAt,
          },
        },
      });
    } catch (error) {
      if (storageKey) {
        await storage.deleteFile(storageKey).catch(() => {});
      }
      console.error('Create document error:', error);
      res.status(500).json({ error: 'Failed to create document' });
    }
  });

  // GET /api/documents - List all documents strictly scoped to req.userId
  router.get('/', async (req, res) => {
    const userId = req.userId!;

    try {
      const documents = await prisma.document.findMany({
        where: { userId },
        orderBy: { updatedAt: 'desc' },
        include: {
          versions: {
            orderBy: { versionNumber: 'desc' },
            select: {
              id: true,
              versionNumber: true,
              isActive: true,
              status: true,
              errorMessage: true,
              summary: true,
              starterQuestions: true,
              createdAt: true,
            },
          },
        },
      });

      const result = documents.map((doc) => {
        const activeVersion =
          doc.versions.find((v) => v.isActive) ?? doc.versions[0] ?? null;
        const latestVersion = doc.versions[0] ?? null;

        return {
          id: doc.id,
          title: doc.title,
          createdAt: doc.createdAt,
          updatedAt: doc.updatedAt,
          activeVersion,
          latestVersion,
        };
      });

      res.status(200).json({ documents: result });
    } catch (error) {
      console.error('List documents error:', error);
      res.status(500).json({ error: 'Failed to list documents' });
    }
  });

  // GET /api/documents/:id - Get document + versions strictly scoped to req.userId
  router.get('/:id', async (req, res) => {
    const userId = req.userId!;
    const documentId = String(req.params.id);

    try {
      const document = await prisma.document.findFirst({
        where: { id: documentId, userId },
        include: {
          versions: {
            orderBy: { versionNumber: 'desc' },
            select: {
              id: true,
              versionNumber: true,
              isActive: true,
              status: true,
              errorMessage: true,
              summary: true,
              starterQuestions: true,
              createdAt: true,
            },
          },
        },
      });

      if (!document) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      res.status(200).json({ document });
    } catch (error) {
      console.error('Get document error:', error);
      res.status(500).json({ error: 'Failed to fetch document' });
    }
  });

  // POST /api/documents/:id/versions - Upload a new version atomically
  router.post('/:id/versions', handlePdfUpload, async (req, res) => {
    const userId = req.userId!;
    const documentId = String(req.params.id);
    const file = req.file;

    if (!file) {
      res.status(400).json({ error: 'PDF file is required (field name: file)' });
      return;
    }

    let storageKey: string | null = null;

    try {
      const ownedDoc = await prisma.document.findFirst({
        where: { id: documentId, userId },
        select: {
          id: true,
          versions: {
            orderBy: { versionNumber: 'desc' },
            take: 1,
            select: { versionNumber: true },
          },
        },
      });

      if (!ownedDoc) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      storageKey = await storage.saveFile(userId, file.originalname, file.buffer);
      const nextVersionNumber = (ownedDoc.versions[0]?.versionNumber ?? 0) + 1;

      const version = await prisma.documentVersion.create({
        data: {
          documentId: ownedDoc.id,
          versionNumber: nextVersionNumber,
          isActive: false,
          status: 'PROCESSING',
          storageKey,
        },
        select: {
          id: true,
          documentId: true,
          versionNumber: true,
          isActive: true,
          status: true,
          summary: true,
          starterQuestions: true,
          createdAt: true,
        },
      });

      void ingestVersion({
        userId,
        documentId: ownedDoc.id,
        versionId: version.id,
        storageKey,
      });

      res.status(202).json({ version });
    } catch (error) {
      if (storageKey) {
        await storage.deleteFile(storageKey).catch(() => {});
      }
      console.error('Upload document version error:', error);
      res.status(500).json({ error: 'Failed to upload new document version' });
    }
  });

  // DELETE /api/documents/:id - True hard delete of files + document (CASCADE)
  router.delete('/:id', async (req, res) => {
    const userId = req.userId!;
    const documentId = String(req.params.id);

    try {
      const ownedDoc = await prisma.document.findFirst({
        where: { id: documentId, userId },
        select: {
          id: true,
          versions: {
            select: { storageKey: true },
          },
        },
      });

      if (!ownedDoc) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      for (const version of ownedDoc.versions) {
        await storage.deleteFile(version.storageKey);
      }

      const deleted = await prisma.document.deleteMany({
        where: { id: ownedDoc.id, userId },
      });

      if (deleted.count === 0) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      res.status(200).json({ ok: true, id: ownedDoc.id });
    } catch (error) {
      console.error('Delete document error:', error);
      res.status(500).json({ error: 'Failed to delete document' });
    }
  });

  return router;
}

export default createDocumentsRouter();
