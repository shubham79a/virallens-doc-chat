import assert from 'node:assert/strict';
import test from 'node:test';

process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5434/virallens?schema=public';
process.env.JWT_SECRET ??= 'test-secret-key-at-least-8-chars';

test('withGeminiRetry retries transient 503/429 errors and succeeds', async () => {
  const { withGeminiRetry } = await import('./gemini.js');

  let attempts = 0;
  const result = await withGeminiRetry(
    async () => {
      attempts += 1;
      if (attempts < 3) {
        const err = new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}') as Error & {
          status?: number;
        };
        err.status = 503;
        throw err;
      }
      return 'ok';
    },
    4,
    10
  );

  assert.equal(result, 'ok');
  assert.equal(attempts, 3);
});

test('withModelFallback switches to fallback model on 503 or 404', async () => {
  const { withModelFallback } = await import('./gemini.js');

  const calledModels: string[] = [];
  const result = await withModelFallback(
    async (model) => {
      calledModels.push(model);
      if (model === 'primary-model') {
        const err = new Error('Model not found') as Error & { status?: number };
        err.status = 404;
        throw err;
      }
      return `answered-by-${model}`;
    },
    'primary-model',
    'fallback-model'
  );

  assert.equal(result, 'answered-by-fallback-model');
  assert.deepEqual(calledModels, ['primary-model', 'fallback-model']);
});

test('formatGeminiErrorMessage extracts clean error.message from JSON payloads', async () => {
  const { formatGeminiErrorMessage } = await import('./gemini.js');

  const rawJsonErr = new Error(
    '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'
  );
  assert.equal(
    formatGeminiErrorMessage(rawJsonErr),
    'This model is currently experiencing high demand.'
  );

  assert.equal(
    formatGeminiErrorMessage(new Error('Plain failure')),
    'Plain failure'
  );
});
