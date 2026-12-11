import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import cookieParser from 'cookie-parser';
import express from 'express';

process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5434/virallens?schema=public';
process.env.JWT_SECRET ??= 'test-secret-key-at-least-8-chars';

test('documents routes enforce tenant 404 isolation and hard delete cleanup', async () => {
  const { AUTH_COOKIE_NAME, signAuthToken } = await import('../middleware/auth.js');
  const { createDocumentsRouter } = await import('./documents.js');

  const docs = [
    {
      id: 'doc_1',
      userId: 'user_a',
      title: 'Private Report',
      createdAt: new Date(),
      updatedAt: new Date(),
      versions: [
        {
          id: 'ver_1',
          versionNumber: 1,
          isActive: true,
          status: 'READY',
          errorMessage: null,
          storageKey: 'user_a/v1-report.pdf',
          summary: 'Summary',
          starterQuestions: ['Q1?', 'Q2?', 'Q3?'],
          createdAt: new Date(),
        },
        {
          id: 'ver_2',
          versionNumber: 2,
          isActive: false,
          status: 'PROCESSING',
          errorMessage: null,
          storageKey: 'user_a/v2-report.pdf',
          summary: null,
          starterQuestions: [],
          createdAt: new Date(),
        },
      ],
    },
  ];

  const deletedStorageKeys: string[] = [];
  const deletedDocQueries: Array<{ id: string; userId: string }> = [];

  const mockPrisma = {
    document: {
      findFirst: async (args: { where: { id: string; userId: string } }) => {
        const match = docs.find(
          (d) => d.id === args.where.id && d.userId === args.where.userId
        );
        return match ?? null;
      },
      findMany: async (args: { where: { userId: string } }) => {
        return docs.filter((d) => d.userId === args.where.userId);
      },
      deleteMany: async (args: { where: { id: string; userId: string } }) => {
        deletedDocQueries.push(args.where);
        const idx = docs.findIndex(
          (d) => d.id === args.where.id && d.userId === args.where.userId
        );
        if (idx === -1) return { count: 0 };
        docs.splice(idx, 1);
        return { count: 1 };
      },
    },
  };

  const mockStorage = {
    saveFile: async () => 'unused',
    readFile: async () => Buffer.from(''),
    deleteFile: async (key: string) => {
      deletedStorageKeys.push(key);
    },
  };

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(
    '/api/documents',
    createDocumentsRouter({
      prisma: mockPrisma as never,
      storage: mockStorage,
      ingestVersion: async () => {},
    })
  );

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}/api/documents`;
    const cookieA = `${AUTH_COOKIE_NAME}=${signAuthToken('user_a')}`;
    const cookieB = `${AUTH_COOKIE_NAME}=${signAuthToken('user_b')}`;

    // Cross-user GET /:id returns 404
    const getByB = await fetch(`${baseUrl}/doc_1`, {
      headers: { Cookie: cookieB },
    });
    assert.equal(getByB.status, 404);

    // Cross-user POST /:id/versions returns 404
    const form = new FormData();
    form.append('file', new Blob(['%PDF-1.4'], { type: 'application/pdf' }), 'test.pdf');
    const postVersionByB = await fetch(`${baseUrl}/doc_1/versions`, {
      method: 'POST',
      headers: { Cookie: cookieB },
      body: form,
    });
    assert.equal(postVersionByB.status, 404);

    // Cross-user DELETE /:id returns 404 and deletes nothing
    const deleteByB = await fetch(`${baseUrl}/doc_1`, {
      method: 'DELETE',
      headers: { Cookie: cookieB },
    });
    assert.equal(deleteByB.status, 404);
    assert.equal(deletedStorageKeys.length, 0);
    assert.equal(docs.length, 1);

    // Owner GET /:id returns 200
    const getByA = await fetch(`${baseUrl}/doc_1`, {
      headers: { Cookie: cookieA },
    });
    assert.equal(getByA.status, 200);

    // Owner DELETE /:id deletes all version files and removes the document row
    const deleteByA = await fetch(`${baseUrl}/doc_1`, {
      method: 'DELETE',
      headers: { Cookie: cookieA },
    });
    assert.equal(deleteByA.status, 200);
    assert.deepEqual(deletedStorageKeys, [
      'user_a/v1-report.pdf',
      'user_a/v2-report.pdf',
    ]);
    assert.deepEqual(deletedDocQueries, [{ id: 'doc_1', userId: 'user_a' }]);
    assert.equal(docs.length, 0);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});
