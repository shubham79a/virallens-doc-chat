import assert from 'node:assert/strict';
import test from 'node:test';

process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5434/virallens?schema=public';
process.env.JWT_SECRET ??= 'test-secret-key-at-least-8-chars';

test('buildHybridRetrievalSql enforces user_id, is_active = true, and READY in SQL WHERE clause', async () => {
  const { buildHybridRetrievalSql } = await import('./retrieval.js');

  const sql = buildHybridRetrievalSql({
    userId: 'user_tenant_1',
    query: 'quarterly revenue',
    vectorLiteral: '[0.1,0.2,0.3]',
    documentIds: ['doc_a', 'doc_b'],
    topK: 8,
  });

  const sqlText = sql.strings.join('?');
  assert.match(sqlText, /WHERE\s+c\."user_id"\s*=\s*\?/i);
  assert.match(sqlText, /AND\s+v\."is_active"\s*=\s*true/i);
  assert.match(sqlText, /AND\s+v\."status"\s*=\s*'READY'::"DocumentStatus"/i);
  assert.match(sqlText, /AND\s+c\."document_id"\s*=\s*ANY\(\?::text\[\]\)/i);
  assert.ok(sql.values.includes('user_tenant_1'));
  assert.ok(sql.values.includes(8));
});

test('retrieveRelevantChunks embeds query and maps SQL rows', async () => {
  const { retrieveRelevantChunks } = await import('./retrieval.js');

  let capturedSql: { strings: readonly string[]; values: unknown[] } | null = null;
  const mockPrisma = {
    $queryRaw: async (sql: { strings: readonly string[]; values: unknown[] }) => {
      capturedSql = sql;
      return [
        {
          chunk_id: 'c1',
          document_id: 'doc_1',
          document_title: 'Q4 Financials',
          version_number: 2,
          page_number: 4,
          chunk_index: 3,
          content: 'Revenue grew 22% YoY.',
          semantic_score: 0.88,
          lexical_score: 0.45,
          hybrid_score: 0.7725,
        },
      ];
    },
  };

  const results = await retrieveRelevantChunks(
    { userId: 'user_123', query: 'revenue growth' },
    {
      prisma: mockPrisma as never,
      embedQuery: async () => [0.5, 0.5],
    }
  );

  assert.ok(capturedSql);
  assert.equal(results.length, 1);
  assert.equal(results[0].documentId, 'doc_1');
  assert.equal(results[0].documentTitle, 'Q4 Financials');
  assert.equal(results[0].versionNumber, 2);
  assert.equal(results[0].pageNumber, 4);
  assert.equal(results[0].semanticScore, 0.88);
});
