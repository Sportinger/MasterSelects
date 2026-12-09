// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import type { AppD1Database } from '../../functions/lib/env';
import { addUsers, d1, grantCredits } from './support/cloudStorageDb';

const admin = vi.hoisted(() => ({ session: null as null | { csrfToken: string } }));
vi.mock('../../functions/lib/adminAuth', () => ({
  requireAdminSession: async () => admin.session,
  hasAdminTrustedOrigin: (request: Request) => request.headers.get('Origin') === 'https://editor.test',
  hasValidAdminCsrf: (request: Request, session: { csrfToken: string }) => request.headers.get('x-masterselects-admin-csrf') === session.csrfToken,
}));
const { onRequest } = await import('../../functions/api/admin/cloud-storage');
const { GB, enableCloudProject, readCloudProject } = await import('../../functions/lib/cloudStorage');

let db: AppD1Database;
const COLLAB_ROOM = { idFromName: (name: string) => name, get: () => ({ fetch: async () => Response.json({ bytes: 3 * GB }) }) };
const call = async (method: 'GET' | 'POST', options: { features?: string; csrf?: string } = {}) => {
  const headers: Record<string, string> = { Origin: 'https://editor.test' };
  if (options.csrf) headers['x-masterselects-admin-csrf'] = options.csrf;
  const request = new Request('https://editor.test/api/admin/cloud-storage', { method, headers });
  const response = await onRequest({ request, env: { COLLAB_FEATURES: options.features ?? 'review,cloud', COLLAB_ROOM, DB: db }, params: {}, data: {} } as never);
  return { status: response.status, body: await response.json() as Record<string, unknown> };
};

beforeEach(async () => {
  const made = d1(); db = made.db; addUsers(made.sqlite, 'ann'); grantCredits(made.sqlite, 'ann', 1000);
  await enableCloudProject(db, 'room-1', 'ann', 'edit', 1 * GB, new Date('2026-12-01T10:00:00Z'));
  admin.session = { csrfToken: 'csrf' };
});

it('runs the daily cloud storage job by hand for the admin only, and reports the operator list without changing anything', async () => {
  expect((await call('POST')).status).toBe(401);
  admin.session = null;
  expect((await call('GET')).status).toBe(401);
  admin.session = { csrfToken: 'csrf' };
  expect((await call('GET', { features: 'review' })).status).toBe(404);
  const report = await call('GET');
  expect(report.body).toMatchObject({ operator: { upcoming: [], deletable: [], held: [] } });
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const run = await call('POST', { csrf: 'csrf' });
  log.mockRestore();
  expect(run.status).toBe(200);
  expect(run.body.day).toMatchObject({ measured: 1, unmeasured: [] });
  expect(await readCloudProject(db, 'room-1')).toMatchObject({ day_max_bytes: 3 * GB });
});
