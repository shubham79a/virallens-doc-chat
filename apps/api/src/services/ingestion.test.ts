import assert from 'node:assert/strict';
import test from 'node:test';

process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5434/virallens?schema=public';
process.env.JWT_SECRET ??= 'test-secret-key-at-least-8-chars';

test('chunkMarkdownByPage tracks page numbers from <!-- PAGE X --> markers', async () => {
  const { chunkMarkdownByPage } = await import('./ingestion.js');

  const md = [
    '<!-- PAGE 1 -->',
    'Introduction on page one.',
    '',
    '<!-- PAGE 2 -->',
    'Findings on page two.',
    '',
    '<!-- PAGE 5 -->',
    'Appendix on page five.',
  ].join('\n');

  const chunks = chunkMarkdownByPage(md, { maxChunkChars: 900, overlapChars: 150 });
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].pageNumber, 1);
  assert.equal(chunks[0].chunkIndex, 0);
  assert.match(chunks[0].content, /Introduction on page one/);

  assert.equal(chunks[1].pageNumber, 2);
  assert.equal(chunks[1].chunkIndex, 1);
  assert.match(chunks[1].content, /Findings on page two/);

  assert.equal(chunks[2].pageNumber, 5);
  assert.equal(chunks[2].chunkIndex, 2);
  assert.match(chunks[2].content, /Appendix on page five/);
});

test('chunkMarkdownByPage never splits table rows and repeats headers on oversized tables', async () => {
  const { chunkMarkdownByPage } = await import('./ingestion.js');

  const header = '| Metric | Q1 Value | Q2 Value | Notes |';
  const separator = '| --- | --- | --- | --- |';
  const rows = Array.from({ length: 12 }, (_, idx) => {
    const num = idx + 1;
    return `| Row-${num} | $${num * 100} | $${num * 120} | Detailed quarterly revenue observation number ${num} |`;
  });

  const md = ['<!-- PAGE 3 -->', header, separator, ...rows].join('\n');

  const chunks = chunkMarkdownByPage(md, { maxChunkChars: 350, overlapChars: 50 });

  assert.ok(chunks.length > 1, 'Expected oversized table to span multiple chunks');

  const seenRows: string[] = [];
  for (const chunk of chunks) {
    assert.equal(chunk.pageNumber, 3);
    const lines = chunk.content.split('\n');
    assert.equal(lines[0], header, 'Each table chunk must start with the header row');
    assert.equal(lines[1], separator, 'Each table chunk must include the separator row');

    for (const line of lines.slice(2)) {
      assert.ok(line.startsWith('| Row-'), `Row must remain intact: ${line}`);
      assert.ok(line.endsWith('|'), `Row must not be truncated mid-row: ${line}`);
      seenRows.push(line);
    }
  }

  assert.equal(seenRows.length, rows.length);
  assert.deepEqual(seenRows, rows);
});
