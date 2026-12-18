// @vitest-environment node
import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequest } from '../../functions/api/admin/repair-feed';
import { insertAppDiagnosticEvents, type AppDiagnosticEventRecord } from '../../functions/lib/appDiagnosticEvents';
import type { AppContext } from '../../functions/lib/env';
import { readRepairFeed } from '../../functions/lib/repairFeed';
import { createMigratedD1 } from '../helpers/migratedD1';

const now = Date.parse('2026-12-18T12:00:00Z');
const week = 7 * 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const a = 'a'.repeat(16);
const b = 'b'.repeat(16);
const secret = 'fixture'.repeat(6);
const opened: ReturnType<typeof createMigratedD1>[] = [];

function world() {
  const instance = createMigratedD1();
  opened.push(instance);
  const { db, sqlite } = instance;
  const add = (id: string, key: string, at: number, agent = 'Chrome', code = '', component = 'test') =>
    sqlite.prepare(`INSERT INTO app_diagnostic_events
      (id,kind,stage,outcome,platform,device_class,browser,occurred_at,received_at,fingerprint,
       message,session_id,user_agent,failure_code,component,context_json,stack)
      VALUES (?, 'client_runtime','logger','failed','linux','desktop','chrome',?,?,?,
              'example','private-session',?,?,?,?,'example stack')`)
      .run(id, iso(at), iso(at), key, agent, code, component, JSON.stringify({ context: { buildId: 'example' } }));
  const feed = (cursor: string | null = null, at = now, cut: string | null = null) =>
    readRepairFeed(db, cursor, cut, at);
  return { db, sqlite, add, feed };
}

afterEach(() => {
  for (const { sqlite } of opened.splice(0)) sqlite.close();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('incremental repair feed', () => {
  it('only reads diagnostics, ignores automation and report-only CSP, and never returns user or session keys', async () => {
    const { add, feed, db } = world();
    add('first', a, now - 60);
    add('second', a, now - 30);
    add('bot', b, now, 'HeadlessChrome');
    add('report', b, now, 'Chrome', 'csp_report_only', 'csp-report');
    const statements = vi.spyOn(db, 'prepare');
    const initial = await feed();
    expect(initial.reset).toBe(true);
    expect(initial.groups).toMatchObject([{ fingerprint: a, sessions: 1, occurrences: 2 }]);
    expect(initial.samples[0]).toMatchObject({ buildId: 'example', stack: 'example stack' });
    expect(JSON.stringify(initial)).not.toContain('private-session');
    expect(statements.mock.calls.every(([sql]) => sql.includes('app_diagnostic_events'))).toBe(true);
    statements.mockClear();
    const idle = await feed(initial.cursor, now + 60_000);
    expect(idle).toMatchObject({ reset: false, groups: [], samples: [], removed: [] });
    expect(statements.mock.calls).toHaveLength(2);
    expect(statements.mock.calls.some(([sql]) => sql.includes('GROUP BY'))).toBe(false);
  });

  it('catches up across equal timestamps, delayed commits and replay without recounting other groups', async () => {
    const { add, feed } = world();
    add('first', a, now);
    add('other', b, now);
    const initial = await feed();
    add('same-time', a, now);
    add('delayed', a, now - 1000);
    const delta = await feed(initial.cursor);
    expect(delta.reset).toBe(false);
    expect(delta.groups).toMatchObject([{ fingerprint: a, events: 3, sessions: 1 }]);
    expect(await feed(initial.cursor)).toEqual(delta);
    expect((await feed(delta.cursor)).groups).toEqual([]);
  });

  it('recounts and retires groups as the window advances even without a new event', async () => {
    const { add, feed } = world();
    add('old', a, now - week + 5);
    add('recent', a, now);
    add('gone', b, now - week + 9);
    const initial = await feed();
    const next = await feed(initial.cursor, now + 10);
    expect(next.groups).toMatchObject([{ fingerprint: a, events: 1 }]);
    expect(next.removed).toEqual([b]);
    expect((await feed(null, now, iso(now - 10))).groups).toEqual(next.groups);
  });

  it('resets after anchor replacement or a large burst, preserving the current seven-day ranking', async () => {
    const { sqlite, add, feed } = world();
    add('first', a, now);
    const initial = await feed();
    sqlite.exec('DELETE FROM app_diagnostic_events');
    add('replacement', b, now);
    const reset = await feed(initial.cursor);
    expect(reset.reset).toBe(true);
    expect(reset.groups.map(row => row.fingerprint)).toEqual([b]);
    for (let index = 0; index < 70; index++) add(String(index), index.toString(16).padStart(16, '0'), now);
    const burst = await feed(reset.cursor);
    expect(burst.reset).toBe(true);
    expect(burst.groups).toHaveLength(71);
  });

  it('requires the private service token before touching D1', async () => {
    const { db } = world();
    const prepare = vi.spyOn(db, 'prepare');
    const call = (token: string) => onRequest({
      request: new Request('https://www.masterselects.com/api/admin/repair-feed', { headers: { authorization: 'Bearer ' + token } }),
      env: { DB: db, MS_SOCIAL_AGENT_TOKEN: secret },
    } as AppContext);
    expect((await call('invalid')).status).toBe(401);
    expect(prepare).not.toHaveBeenCalled();
    const response = await call(secret);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(await response.json()).toMatchObject({ feed: { reset: true, groups: [] } });
  });

  it('sends one signed, empty hint after a committed batch and tolerates a receiver outage', async () => {
    const { db } = world();
    const requests: Request[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      requests.push(new Request(url, init));
      throw new Error('offline');
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const tasks: Promise<unknown>[] = [];
    const context = {
      request: new Request('https://www.masterselects.com/api/analytics/diagnostics'),
      env: { ENVIRONMENT: 'production', MS_SOCIAL_AGENT_TOKEN: secret },
      waitUntil: (task: Promise<unknown>) => tasks.push(task),
    } as unknown as AppContext;
    const event = { id: 'incident', kind: 'client_runtime', fingerprint: a, platform: 'linux', browser: 'chrome',
      stage: 'logger', outcome: 'failed', deviceClass: 'desktop', repeatCount: 1, message: 'do not forward',
      occurredAt: iso(now), receivedAt: iso(now) } as AppDiagnosticEventRecord;
    await insertAppDiagnosticEvents(db, [event, { ...event, id: 'another' }], context);
    await insertAppDiagnosticEvents(db, [{ ...event, id: 'report', failureCode: 'csp_report_only' }], context);
    await insertAppDiagnosticEvents(db, [{ ...event, id: 'ai', kind: 'ai_generation' }], context);
    context.env.ENVIRONMENT = 'preview';
    await insertAppDiagnosticEvents(db, [{ ...event, id: 'preview' }], context);
    await Promise.all(tasks);
    expect(requests).toHaveLength(1);
    const request = requests[0];
    expect(request.method).toBe('POST');
    // The deployed Workers compatibility date supports manual redirects, but not 'error'.
    expect(request.redirect).toBe('manual');
    expect(request.body).toBeNull();
    expect(request.headers.has('authorization')).toBe(false);
    const signature = createHmac('sha256', secret).update('ms-repair-wake-v1:' + request.headers.get('x-repair-time')).digest('hex');
    expect(request.headers.get('x-repair-signature')).toBe(signature);
    const changes = vi.spyOn(db, 'batch').mockResolvedValue([{ meta: { changes: 0 } }]);
    context.env.ENVIRONMENT = 'production';
    expect((await insertAppDiagnosticEvents(db, [event], context)).written).toBe(0);
    expect(tasks).toHaveLength(1);
    changes.mockRestore();
  });
});
