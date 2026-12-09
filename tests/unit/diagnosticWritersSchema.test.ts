import { describe, expect, it, vi } from 'vitest';
import { onRequest as cspReport } from '../../functions/api/analytics/csp-report';
import { DIAGNOSTIC_ACCEPTED_VALUES, onRequest as diagnostics } from '../../functions/api/analytics/diagnostics';
import { onRequest as productEvents } from '../../functions/api/analytics/events';
import {
  APP_DIAGNOSTIC_COLUMN_VALUES,
  classifyDiagnosticBrowser,
  classifyDiagnosticDeviceClass,
  classifyDiagnosticPlatform,
  insertAppDiagnosticEvents,
  type AppDiagnosticEventRecord,
} from '../../functions/lib/appDiagnosticEvents';
import type { AppContext } from '../../functions/lib/env';
import { recordServerFunctionError } from '../../functions/lib/serverFunctionDiagnostics';
import { reportOnlyCspDiagnosticSql } from '../../functions/lib/diagnosticTraffic';
import { createMigratedD1 } from '../helpers/migratedD1';

// The route tests use database fakes that never check the schema. CSP reports wrote outcome 'reported',
// which the table's CHECK rejects: every report-only batch failed in production D1 from 30.10. on.
// These tests write through the real routes into SQLite with all migrations applied.

function createKv() {
  const values = new Map<string, string>();
  return {
    delete: async (key: string) => { values.delete(key); },
    get: async (key: string) => values.get(key) ?? null,
    list: async () => ({ keys: [], list_complete: true }),
    put: async (key: string, value: string) => { values.set(key, String(value)); },
  };
}

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
  'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0',
  'curl/8.0', '',
];

function world() {
  const { db, sqlite } = createMigratedD1();
  const env = { DB: db, KV: createKv(), SESSION_SECRET: 'schema-test-secret' };
  const context = (path: string, body: string, headers: Record<string, string> = {}, data: Record<string, unknown> = {}) => ({
    data, env, params: {}, next: vi.fn(), waitUntil: vi.fn(),
    request: new Request(`https://masterselects.com${path}`, {
      method: 'POST', body,
      headers: { Origin: 'https://masterselects.com', 'Content-Type': 'application/json', 'User-Agent': USER_AGENTS[0], ...headers },
    }),
  }) as unknown as AppContext;
  const rows = (table: string) => sqlite.prepare(`SELECT * FROM ${table}`).all() as Array<Record<string, unknown>>;
  const allowed = (column: string) => {
    const sql = (sqlite.prepare("SELECT sql FROM sqlite_master WHERE name = 'app_diagnostic_events'").get() as { sql: string }).sql;
    const list = new RegExp(`${column} TEXT[^,]*?CHECK \\(${column} IN \\(([^)]*)\\)`).exec(sql)?.[1];
    if (!list) throw new Error(`no CHECK for ${column}`);
    return new Set(list.split(',').map(value => value.trim().replace(/^'|'$/g, '')));
  };
  return { context, rows, allowed, sqlite };
}

const row = (id: string, outcome: string): AppDiagnosticEventRecord => ({
  appVersion: null, browser: 'other', component: 'schema-test', contextJson: null, country: null, deviceClass: 'desktop',
  deviceId: null, errorName: null, failureCode: null, fingerprint: null, id, kind: 'client_runtime', message: null, model: null,
  occurredAt: '2026-12-09T00:00:00.000Z', outcome, outputType: null, pagePath: null, platform: 'other', provider: null,
  providerTaskId: null, receivedAt: '2026-12-09T00:00:00.000Z', repeatCount: 1, sessionId: null, stack: null, stage: 'test',
  userAgent: null, userId: null,
});

describe('diagnostic writers against the real schema', () => {
  it('stores report-only and enforced CSP violations (report-only used to be rejected by the CHECK)', async () => {
    const { context, rows } = world();
    for (const disposition of ['report', 'enforce']) {
      const body = JSON.stringify({ 'csp-report': {
        'document-uri': 'https://masterselects.com/editor', 'effective-directive': 'script-src', 'blocked-uri': 'inline', disposition,
      } });
      expect((await cspReport(context('/api/analytics/csp-report', body, { 'Content-Type': 'application/csp-report' }))).status).toBe(204);
    }
    expect(rows('app_diagnostic_events').map(entry => [entry.outcome, entry.failure_code])).toEqual([
      ['failed', 'csp_report_only'], ['failed', 'csp_violation'],
    ]);
  });

  it('keeps report-only CSP out of the error list (new failure code and historic disposition), but not enforced or legacy ones', async () => {
    const { context, sqlite } = world();
    for (const [disposition, path] of [['report', '/a'], ['enforce', '/b'], [undefined, '/c']] as const) {
      const body = JSON.stringify({ 'csp-report': {
        'document-uri': `https://masterselects.com${path}`, 'effective-directive': 'script-src', 'blocked-uri': 'inline',
        ...(disposition ? { disposition } : {}),
      } });
      await cspReport(context('/api/analytics/csp-report', body, { 'Content-Type': 'application/csp-report' }));
    }
    sqlite.prepare(`INSERT INTO app_diagnostic_events (id, kind, stage, outcome, platform, device_class, browser, occurred_at, component, failure_code, context_json, page_path)
      VALUES ('historic', 'client_runtime', 'csp_report', 'failed', 'other', 'desktop', 'other', 't', 'csp-report', 'csp_violation', '{"disposition":"report"}', '/d')`).run();
    const listed = sqlite.prepare(`SELECT page_path FROM app_diagnostic_events WHERE NOT ${reportOnlyCspDiagnosticSql} ORDER BY page_path`).all();
    expect(listed.map(entry => (entry as { page_path: string }).page_path)).toEqual(['/b', '/c']);
  });

  it('knows exactly the values the table allows', () => {
    const { allowed } = world();
    for (const [column, values] of Object.entries(APP_DIAGNOSTIC_COLUMN_VALUES)) {
      expect(new Set(values), column).toEqual(allowed(column));
    }
  });

  it('accepts in the diagnostics route only values the table allows', () => {
    const { allowed } = world();
    for (const [column, values] of Object.entries(DIAGNOSTIC_ACCEPTED_VALUES)) {
      expect([...values].filter(value => !allowed(column).has(value)), column).toEqual([]);
    }
  });

  it('classifies every user agent into allowed platform, device class and browser values', () => {
    const { allowed } = world();
    for (const agent of USER_AGENTS) {
      expect(allowed('platform').has(classifyDiagnosticPlatform(agent)), agent).toBe(true);
      expect(allowed('device_class').has(classifyDiagnosticDeviceClass(agent)), agent).toBe(true);
      expect(allowed('browser').has(classifyDiagnosticBrowser(agent)), agent).toBe(true);
    }
  });

  it('stores a browser runtime diagnostic for every accepted outcome', async () => {
    const { context, rows } = world();
    const events = [...DIAGNOSTIC_ACCEPTED_VALUES.outcome].map((outcome, index) => ({
      id: `runtime-event-${index}-0000`, kind: 'client_runtime', stage: 'window_error', outcome,
      platform: 'linux', deviceClass: 'desktop', browser: 'chrome', occurredAt: new Date().toISOString(),
      message: 'boom', sessionId: 'session:12345678', pagePath: '/editor',
    }));
    const response = await diagnostics(context('/api/analytics/diagnostics', JSON.stringify({ events })));
    expect(await response.json()).toMatchObject({ accepted: events.length, ok: true });
    expect(rows('app_diagnostic_events')).toHaveLength(events.length);
  });

  it('stores a server Function error row', async () => {
    const { context, rows } = world();
    expect(await recordServerFunctionError(context('/api/me', ''), new TypeError('x is undefined'))).toBe(true);
    expect(rows('app_diagnostic_events')[0]).toMatchObject({ component: 'pages-function', outcome: 'failed', page_path: '/api/me' });
  });

  it('stores product analytics events', async () => {
    const { context, rows } = world();
    const response = await productEvents(context('/api/analytics/events', JSON.stringify({ events: [{
      appVersion: '3.6.9', eventVersion: 1, id: 'event:12345678', name: 'media_import_completed',
      occurredAt: new Date().toISOString(), sessionId: 'session:12345678',
      properties: { imported_count: 1, requested_count: 1, runtime_bucket: '1_5s', source: 'picker' },
    }] })));
    expect(response.status).toBe(202);
    expect(rows('product_analytics_events')).toHaveLength(1);
  });

  it('rejects and counts a row the CHECK would silently skip, and writes the rest', async () => {
    const { db, sqlite } = createMigratedD1();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await insertAppDiagnosticEvents(db, [row('good-1', 'failed'), row('bad-1', 'reported'), row('good-2', 'succeeded')]);
    expect(result).toEqual({ written: 2, failed: 1 });
    expect(sqlite.prepare('SELECT id FROM app_diagnostic_events ORDER BY id').all().map(entry => (entry as { id: string }).id)).toEqual(['good-1', 'good-2']);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("1 of 3 diagnostic rows rejected: schema-test: outcome 'reported'"));
    error.mockRestore();
  });

  it('keeps the good rows when the database throws for one row (a batch is one transaction)', async () => {
    const { db, sqlite } = createMigratedD1();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const orphan = { ...row('orphan', 'failed'), userId: 'user-that-does-not-exist' };
    const result = await insertAppDiagnosticEvents(db, [row('good-1', 'failed'), orphan, row('good-2', 'failed')]);
    expect(result).toEqual({ written: 2, failed: 1 });
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM app_diagnostic_events').get()).toEqual({ n: 2 });
    error.mockRestore();
  });
});
