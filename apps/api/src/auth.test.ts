import assert from 'node:assert/strict';
import test from 'node:test';

process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5434/virallens?schema=public';
process.env.JWT_SECRET ??= 'test-secret-key-at-least-8-chars';

test('signAuthToken and verifyAuthToken round-trip userId', async () => {
  const { signAuthToken, verifyAuthToken } = await import('./middleware/auth.js');
  const token = signAuthToken('user_123');
  assert.equal(verifyAuthToken(token), 'user_123');
  assert.equal(verifyAuthToken('invalid.token.value'), null);
});
