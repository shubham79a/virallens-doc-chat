import assert from 'node:assert/strict';
import test from 'node:test';

test('default API_URL points to localhost:4000', () => {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
  assert.equal(apiUrl, 'http://localhost:4000');
});
