import { runCloudStorageDay, type CloudStorageDay } from '../../../functions/lib/cloudStorage';
import type { AppD1Database, AppDurableObjectNamespace } from '../../../functions/lib/env';

/** What the daily run needs from the worker. The D1 binding and the cron trigger are wired in wrangler.toml by hand. */
export interface CloudStorageCronEnv { COLLAB_FEATURES?: string; COLLAB_ROOM?: AppDurableObjectNamespace; DB?: AppD1Database }

/**
 * The daily cloud storage job of this worker (a Cron Trigger calls `scheduled`): measures every room in the cloud
 * and charges the months that are due. Says in the log when it cannot run or what it did, never silently.
 */
export async function runCloudStorageCron(scheduledTime: number, env: CloudStorageCronEnv): Promise<CloudStorageDay | { skipped: 'disabled' | 'no-database' }> {
  if (!env.DB) {
    if (env.COLLAB_FEATURES?.includes('cloud')) console.error('Cloud storage: the daily run has no DB binding');
    return { skipped: 'no-database' };
  }
  const day = await runCloudStorageDay({ COLLAB_FEATURES: env.COLLAB_FEATURES, COLLAB_ROOM: env.COLLAB_ROOM, DB: env.DB }, new Date(scheduledTime));
  if ('skipped' in day) return day;
  const failed = day.billing.results.filter(result => result.status === 'insufficient').map(result => result.roomId);
  console.log('Cloud storage: daily run', { month: day.billing.month, measured: day.measured, unmeasured: day.unmeasured, charged: day.billing.results.length - failed.length, unpaid: failed });
  return day;
}
