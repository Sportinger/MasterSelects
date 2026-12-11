/**
 * Which media in the cloud need a paid plan of the paying person. Decision (Roman, 2026-12-10): "Originale nur mit
 * Abo". The project itself and its previews stay possible without a plan.
 *
 * `CLOUD_PLAN_NEEDED_FOR` is the one setting: `'originals'` today, `'media'` makes previews, pictures, analyses and
 * infos need a plan as well, `null` lifts the rule. Nothing already in the cloud is removed or locked when a plan ends:
 * only new uploads of these kinds are refused (`plan_required`), and what is there stays readable and charged.
 */
import type { CloudMediaKind } from '../../src/collab/media/cloudFormat';
import type { CloudPlanTier } from '../../src/collab/cloudView';
import type { AppD1Database } from './env';

export const CLOUD_PLAN_NEEDED_FOR: CloudPlanTier | null = 'originals';

/** An account may be given the originals without a plan: a row in `entitlements` with this key and a true value. */
export const CLOUD_PLAN_ENTITLEMENT = 'cloud_originals';

export const PLAN_REQUIRED_MESSAGE = 'Keeping the originals in the cloud needs a plan.';
export const PLAN_ENDED_NOTE = 'The plan of the paying person ended: new originals are not uploaded. What is in the cloud stays and is still charged.';

/** Whether uploading this kind of media needs a plan under `setting`. */
export function planNeeded(kind: CloudMediaKind, setting: CloudPlanTier | null = CLOUD_PLAN_NEEDED_FOR): boolean {
  if (!setting) return false;
  return setting === 'media' || kind === 'original';
}

/**
 * A running paid plan: a subscription other than free that is active or trialing, or a cancelled one until the end of
 * the period paid for (the Stripe webhook already writes plan `free` for it, so the plan id is not asked there; a plan
 * past due is not paid and does not count). Or the entitlement `cloud_originals`. A database error counts as no plan and
 * is logged, so nothing new goes up unchecked.
 */
export async function hasCloudPlan(db: AppD1Database, userId: string | null | undefined, now: Date): Promise<boolean> {
  if (!userId) return false;
  try {
    const row = await db
      .prepare(
        `SELECT 1 AS ok FROM subscriptions
         WHERE user_id = ?
           AND ((plan_id != 'free' AND status IN ('active', 'trialing'))
             OR (status = 'canceled' AND current_period_end IS NOT NULL AND current_period_end > ?))
         UNION ALL
         SELECT 1 AS ok FROM entitlements
         WHERE user_id = ? AND feature_key = ? AND value IN ('true', '1', 'enabled', 'yes')
         LIMIT 1`,
      )
      .bind(userId, now.toISOString(), userId, CLOUD_PLAN_ENTITLEMENT)
      .first<{ ok: number }>();
    return !!row;
  } catch (error) {
    console.warn('[cloud] The plan of an account could not be read; it counts as none', error);
    return false;
  }
}
