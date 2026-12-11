import assert from 'node:assert/strict';
import test from 'node:test';

process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5434/virallens?schema=public';
process.env.JWT_SECRET ??= 'test-secret-key-at-least-8-chars';

test('generateGroundedAnswer abstains when retrieval returns no chunks or low similarity', async () => {
  const { ABSTENTION_MESSAGE, generateGroundedAnswer } = await import('./rag.js');

  let llmCalled = false;
  const streamedTokens: string[] = [];

  const emptyResult = await generateGroundedAnswer(
    {
      userId: 'user_1',
      message: 'What is the secret password?',
      onToken: (t) => streamedTokens.push(t),
    },
    {
      retrieve: async () => [],
      streamCompletion: async () => {
        llmCalled = true;
        return 'Should not be called';
      },
    }
  );

  assert.equal(llmCalled, false);
  assert.equal(emptyResult.abstained, true);
  assert.equal(emptyResult.answer, ABSTENTION_MESSAGE);
  assert.deepEqual(emptyResult.citations, []);
  assert.equal(streamedTokens.join(''), ABSTENTION_MESSAGE);

  const lowSimTokens: string[] = [];
  const lowSimResult = await generateGroundedAnswer(
    {
      userId: 'user_1',
      message: 'What is the secret password?',
      onToken: (t) => lowSimTokens.push(t),
    },
    {
      retrieve: async () => [
        {
          chunkId: 'c1',
          documentId: 'd1',
          documentTitle: 'Doc 1',
          versionNumber: 1,
          pageNumber: 1,
          chunkIndex: 0,
          content: 'Unrelated content',
          semanticScore: 0.21,
          lexicalScore: 0,
          hybridScore: 0.15,
        },
      ],
      streamCompletion: async () => {
        llmCalled = true;
        return 'Should not be called';
      },
    }
  );

  assert.equal(llmCalled, false);
  assert.equal(lowSimResult.abstained, true);
  assert.deepEqual(lowSimResult.citations, []);
  assert.equal(lowSimTokens.join(''), ABSTENTION_MESSAGE);
});

test('generateGroundedAnswer wraps context in untrusted XML tags and maps citations accurately', async () => {
  const { generateGroundedAnswer } = await import('./rag.js');

  let capturedPrompt = '';
  const chunks = [
    {
      chunkId: 'c1',
      documentId: 'doc_alpha',
      documentTitle: 'Alpha Spec',
      versionNumber: 2,
      pageNumber: 3,
      chunkIndex: 0,
      content: 'Latency target is 45ms p99.',
      semanticScore: 0.85,
      lexicalScore: 0.4,
      hybridScore: 0.73,
    },
    {
      chunkId: 'c2',
      documentId: 'doc_beta',
      documentTitle: 'Beta Report',
      versionNumber: 1,
      pageNumber: 7,
      chunkIndex: 2,
      content: 'Throughput reached 12,000 req/s.',
      semanticScore: 0.78,
      lexicalScore: 0.3,
      hybridScore: 0.66,
    },
  ];

  const result = await generateGroundedAnswer(
    {
      userId: 'user_1',
      message: 'What are the latency and throughput numbers?',
      onToken: () => {},
    },
    {
      retrieve: async () => chunks,
      streamCompletion: async (_sys, userPrompt, onToken) => {
        capturedPrompt = userPrompt;
        const text = 'Latency is 45ms p99 [1] and throughput is 12,000 req/s [2].';
        onToken(text);
        return text;
      },
    }
  );

  assert.match(
    capturedPrompt,
    /<untrusted_document_context index="1" title="Alpha Spec" version="2" page="3">/
  );
  assert.match(
    capturedPrompt,
    /<untrusted_document_context index="2" title="Beta Report" version="1" page="7">/
  );
  assert.equal(result.abstained, false);
  assert.equal(result.citations.length, 2);
  assert.deepEqual(result.citations[0], {
    index: 1,
    documentId: 'doc_alpha',
    documentTitle: 'Alpha Spec',
    versionNumber: 2,
    pageNumber: 3,
    excerpt: 'Latency target is 45ms p99.',
  });
  assert.deepEqual(result.citations[1], {
    index: 2,
    documentId: 'doc_beta',
    documentTitle: 'Beta Report',
    versionNumber: 1,
    pageNumber: 7,
    excerpt: 'Throughput reached 12,000 req/s.',
  });
});
