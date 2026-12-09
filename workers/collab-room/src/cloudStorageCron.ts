import { isCloudStorageEnabled, runCloudStorageDay, type CloudStorageDay } from '../../../functions/lib/cloudStorage';
import type { AppD1Database, AppDurableObjectNamespace } from '../../../functions/lib/env';

/**
 * What the daily run needs from the worker (workers/collab-room/wrangler.toml). The one room worker serves the
 * production and the preview Pages project, which keep `cloud_projects` in different D1 databases: `DB` with
 * `COLLAB_FEATURES` is production, `PREVIEW_DB` with `PREVIEW_COLLAB_FEATURES` the preview. Each is switched on by
 * its own part `cloud`, so a deploy without it changes nothing for that database.
 */
export interface CloudStorageCronEnv {
  COLLAB_ROOM?: AppDurableObjectNamespace;
  COLLAB_FEATURES?: string;
  DB?: AppD1Database;
  PREVIEW_COLLAB_FEATURES?: string;
  PREVIEW_DB?: AppD1Database;
}
export type CloudStorageTarget = 'production' | 'preview';
export type CloudStorageCronResult = CloudStorageDay | { skipped: 'disabled' | 'no-database' };

/** Runs the day for one database. Says in the log when it cannot run or what it did, never silently. */
async function runTarget(target: CloudStorageTarget, features: string | undefined, db: AppD1Database | undefined, env: CloudStorageCronEnv, now: Date): Promise<CloudStorageCronResult> {
  if (!isCloudStorageEnabled({ COLLAB_FEATURES: features })) {
    console.log(`Cloud storage (${target}): off, the part cloud is not switched on for this database`);
    return { skipped: 'disabled' };
  }
  if (!db) {
    console.error(`Cloud storage (${target}): the daily run has no DB binding`);
    return { skipped: 'no-database' };
  }
  const day = await runCloudStorageDay({ COLLAB_FEATURES: features, COLLAB_ROOM: env.COLLAB_ROOM, DB: db }, now);
  if ('skipped' in day) return day;
  const failed = day.billing.results.filter(result => result.status === 'insufficient').map(result => result.roomId);
  const { upcoming, deletable, held } = day.operator;
  console.log(`Cloud storage (${target}): daily run`, { month: day.billing.month, measured: day.measured, unmeasured: day.unmeasured,
    charged: day.billing.results.length - failed.length, unpaid: failed, deletionUpcoming: upcoming.length, deletable: deletable.length, held: held.length });
  return day;
}

/**
 * The daily cloud storage job of this worker (a Cron Trigger calls `scheduled`): for each database whose part `cloud`
 * is on, measures every room in the cloud and charges the months that are due. One failing database does not stop
 * the other; its error is logged and rethrown at the end, so the Cron Trigger shows the run as failed.
 */
export async function runCloudStorageCron(scheduledTime: number, env: CloudStorageCronEnv): Promise<Record<CloudStorageTarget, CloudStorageCronResult>> {
  const now = new Date(scheduledTime);
  const targets: Array<[CloudStorageTarget, string | undefined, AppD1Database | undefined]> = [
    ['production', env.COLLAB_FEATURES, env.DB],
    ['preview', env.PREVIEW_COLLAB_FEATURES, env.PREVIEW_DB],
  ];
  const results = {} as Record<CloudStorageTarget, CloudStorageCronResult>;
  const errors: unknown[] = [];
  for (const [target, features, db] of targets) {
    try { results[target] = await runTarget(target, features, db, env, now); }
    catch (error) { console.error(`Cloud storage (${target}): the daily run failed`, error); errors.push(error); }
  }
  if (errors.length) throw errors[0];
  return results;
}
