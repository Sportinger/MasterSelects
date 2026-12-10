import { hasAdminTrustedOrigin, hasValidAdminCsrf, requireAdminSession } from '../../lib/adminAuth';
import { holdCloudProject } from '../../lib/cloudEnforcement';
import { isCloudStorageEnabled, operatorDeletionReport, runCloudStorageDay } from '../../lib/cloudStorage';
import { json, methodNotAllowed } from '../../lib/db';
import type { AppContext, AppRouteHandler } from '../../lib/env';

/**
 * Cloud storage for the operator, on this deployment's own database. GET: the deletion report (room ids, sizes and
 * dates only; it changes nothing). POST: the daily run by hand, the same `runCloudStorageDay` the room worker's Cron
 * Trigger calls, so a run can be checked without waiting for the trigger (measurement and charge; the enforcement steps run
 * only in the worker, which has their secrets). POST `{ "action": "hold" | "release", "roomId": "…" }`: the operator keeps
 * a room from being deleted, or lets it go again. All only with the part `cloud`.
 */
export const onRequest: AppRouteHandler = async (context: AppContext): Promise<Response> => {
  const { request, env } = context;
  if (request.method !== 'GET' && request.method !== 'POST') return methodNotAllowed(['GET', 'POST']);
  const session = await requireAdminSession(context);
  if (!session || (request.method === 'POST' && (!hasAdminTrustedOrigin(request) || !hasValidAdminCsrf(request, session))))
    return json({ error: 'unauthorized', message: 'Admin login required.' }, { status: 401 });
  if (!isCloudStorageEnabled(env)) return json({ error: 'cloud_storage_unavailable', message: 'The part cloud is off on this deployment.' }, { status: 404 });
  const now = new Date();
  if (request.method === 'GET') return json({ at: now.toISOString(), operator: await operatorDeletionReport(env.DB, now) });
  const body = await request.json().catch(() => ({})) as { action?: unknown; roomId?: unknown };
  if (body.action === 'hold' || body.action === 'release') {
    if (typeof body.roomId !== 'string' || !body.roomId) return json({ error: 'invalid_room' }, { status: 400 });
    const held = await holdCloudProject(env.DB, body.roomId, body.action === 'hold', now);
    console.log(`Cloud storage: operator ${body.action}`, body.roomId, held);
    return held ? json({ ok: true, roomId: body.roomId, hold: body.action === 'hold' }) : json({ error: 'unknown_room' }, { status: 404 });
  }
  const day = await runCloudStorageDay(env, now);
  console.log('Cloud storage: daily run by hand', 'skipped' in day ? day : { month: day.billing.month, measured: day.measured, unmeasured: day.unmeasured });
  return json({ at: now.toISOString(), day });
};
