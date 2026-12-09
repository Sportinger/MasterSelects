import { hasAdminTrustedOrigin, hasValidAdminCsrf, requireAdminSession } from '../../lib/adminAuth';
import { isCloudStorageEnabled, operatorDeletionReport, runCloudStorageDay } from '../../lib/cloudStorage';
import { json, methodNotAllowed } from '../../lib/db';
import type { AppContext, AppRouteHandler } from '../../lib/env';

/**
 * Cloud storage for the operator, on this deployment's own database. GET: the deletion report (room ids, sizes and
 * dates only; it changes nothing). POST: the daily run by hand, the same `runCloudStorageDay` the room worker's Cron
 * Trigger calls, so a run can be checked without waiting for the trigger. Both only with the part `cloud`.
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
  const day = await runCloudStorageDay(env, now);
  console.log('Cloud storage: daily run by hand', 'skipped' in day ? day : { month: day.billing.month, measured: day.measured, unmeasured: day.unmeasured });
  return json({ at: now.toISOString(), day });
};
