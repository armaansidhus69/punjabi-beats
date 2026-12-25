import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearRecentLogs,
  createRequestId,
  emitLog,
  exportDiagnostics,
  getRecentLogs,
  redactSensitive,
  scrubUrlTokens,
  withTiming,
} from '../logger.ts';

describe('structured logger', () => {
  it('redacts sensitive keys recursively', () => {
    const out = redactSensitive({
      userId: 'u_1',
      token: 'secret-jwt',
      nested: {
        authorization: 'Bearer abc',
        password: '123',
        safe: 'ok',
      },
    }) as Record<string, unknown>;

    assert.equal(out.userId, 'u_1');
    assert.equal(out.token, '[REDACTED]');
    const nested = out.nested as Record<string, unknown>;
    assert.equal(nested.authorization, '[REDACTED]');
    assert.equal(nested.password, '[REDACTED]');
    assert.equal(nested.safe, 'ok');
  });

  it('stores structured entries in bounded ring buffer', () => {
    clearRecentLogs();
    const requestId = createRequestId('test');
    const entry = emitLog('warn', 'saavn', 'mirror.failed', {
      requestId,
      durationMs: 42.7,
      context: { base: 'https://example.com', access_token: 'xyz' },
      error: new Error('timeout'),
    });

    assert.equal(entry.level, 'warn');
    assert.equal(entry.service, 'saavn');
    assert.equal(entry.event, 'mirror.failed');
    assert.equal(entry.requestId, requestId);
    assert.equal(entry.durationMs, 43);
    assert.equal(entry.context?.access_token, '[REDACTED]');
    assert.equal(entry.error?.message, 'timeout');
    assert.equal(getRecentLogs().length, 1);
  });

  it('measures latency and logs outcome in withTiming', async () => {
    clearRecentLogs();
    const val = await withTiming('db', 'query', async () => 'done', { table: 'user_library' });
    assert.equal(val, 'done');
    const logs = getRecentLogs();
    assert.equal(logs.length, 1);
    assert.equal(logs[0].event, 'query.ok');
    assert.equal(typeof logs[0].durationMs, 'number');
  });

  it('scrubs query tokens from URLs and exports diagnostics', () => {
    clearRecentLogs();
    const cleaned = scrubUrlTokens('wss://x.supabase.co/functions/v1/jam?token=secret123&room=ABC');
    assert.equal(cleaned, 'wss://x.supabase.co/functions/v1/jam?token=[REDACTED]&room=ABC');

    emitLog('error', 'jam', 'ws.error', {
      error: new Error('Failed wss://x.supabase.co?access_token=abc999'),
    });
    const diag = exportDiagnostics();
    assert.equal(diag.count, 1);
    assert.equal(diag.logs[0].error?.message, 'Failed wss://x.supabase.co?access_token=[REDACTED]');
    assert.ok(diag.logs[0].env === 'development' || diag.logs[0].env === 'production');
  });
});
