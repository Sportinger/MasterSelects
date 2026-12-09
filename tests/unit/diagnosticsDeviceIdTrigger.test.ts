import { describe, expect, it } from 'vitest';

import {
  insertAppDiagnosticEvents,
  prepareAppDiagnosticEventInsert,
  type AppDiagnosticEventRecord,
} from '../../functions/lib/appDiagnosticEvents';
import { createMigratedD1 } from '../helpers/migratedD1';

// Old Pages deployments stay reachable at their own address and still write a device ID with their own
// Functions. Migration 0031 clears it in the database, whatever code wrote the row.

const event = (id: string, overrides: Partial<AppDiagnosticEventRecord> = {}): AppDiagnosticEventRecord => ({
  appVersion: '3.6.9', browser: 'chrome', component: 'timeline', contextJson: '{"context":{"uptimeMs":4000}}',
  country: 'US', deviceClass: 'desktop', deviceId: `device:${id}`, errorName: 'TypeError', failureCode: 'javascript_error',
  fingerprint: 'a1b2c3d4e5f60718', id, kind: 'client_runtime', message: 'boom', model: null,
  occurredAt: '2026-12-09T15:00:00.000Z', outcome: 'failed', outputType: null, pagePath: '/editor', platform: 'windows',
  provider: null, providerTaskId: null, receivedAt: '2026-12-09T15:00:01.000Z', repeatCount: 1,
  sessionId: `session:${id}`, stack: 'at x', stage: 'window_error', userAgent: 'Mozilla/5.0', userId: null,
  ...overrides,
} as AppDiagnosticEventRecord);

function rows(sqlite: ReturnType<typeof createMigratedD1>['sqlite']) {
  return sqlite.prepare('SELECT id, device_id, session_id, message, app_version FROM app_diagnostic_events ORDER BY id').all() as
    Array<{ id: string; device_id: string | null; session_id: string | null; message: string | null; app_version: string | null }>;
}

describe('no device ID in stored error reports (migration 0031)', () => {
  it('an old deployment that inserts a device ID ends with NULL; the rest of the row stays', async () => {
    const { db, sqlite } = createMigratedD1();
    await prepareAppDiagnosticEventInsert(db, event('old-1')).run();
    expect(rows(sqlite)).toEqual([{ id: 'old-1', device_id: null, session_id: 'session:old-1', message: 'boom', app_version: '3.6.9' }]);
  });

  it('INSERT OR IGNORE still ignores a duplicate without an error and without touching the stored row', async () => {
    const { db, sqlite } = createMigratedD1();
    await prepareAppDiagnosticEventInsert(db, event('dup')).run();
    await prepareAppDiagnosticEventInsert(db, event('dup', { message: 'second' })).run();
    expect(rows(sqlite)).toEqual([{ id: 'dup', device_id: null, session_id: 'session:dup', message: 'boom', app_version: '3.6.9' }]);
  });

  it('a batch insert (one transaction) writes every row, each without a device ID', async () => {
    const { db, sqlite } = createMigratedD1();
    const result = await insertAppDiagnosticEvents(db, [event('b1'), event('b2', { deviceId: null }), event('b3')]);
    expect(result).toEqual({ written: 3, failed: 0 });
    expect(rows(sqlite).map(row => [row.id, row.device_id])).toEqual([['b1', null], ['b2', null], ['b3', null]]);
  });

  it('an UPDATE that sets a device ID is cleared as well', async () => {
    const { db, sqlite } = createMigratedD1();
    await prepareAppDiagnosticEventInsert(db, event('u1', { deviceId: null })).run();
    sqlite.prepare("UPDATE app_diagnostic_events SET device_id = 'device:late', repeat_count = 2 WHERE id = 'u1'").run();
    const [row] = sqlite.prepare("SELECT device_id, repeat_count FROM app_diagnostic_events WHERE id = 'u1'").all() as Array<Record<string, unknown>>;
    expect(row).toEqual({ device_id: null, repeat_count: 2 });
  });

  it('holds with recursive triggers switched on (the D1 default is not documented)', async () => {
    const { db, sqlite } = createMigratedD1();
    sqlite.exec('PRAGMA recursive_triggers = ON;');
    await insertAppDiagnosticEvents(db, [event('r1'), event('r2')]);
    sqlite.prepare("UPDATE app_diagnostic_events SET device_id = 'device:x' WHERE id = 'r1'").run();
    expect(rows(sqlite).map(row => row.device_id)).toEqual([null, null]);
  });

  it('the triggers exist under their names', () => {
    const { sqlite } = createMigratedD1();
    const names = (sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'app_diagnostic_events' ORDER BY name").all() as Array<{ name: string }>)
      .map(row => row.name);
    expect(names).toEqual(['app_diagnostic_events_no_device_id_insert', 'app_diagnostic_events_no_device_id_update']);
  });
});
