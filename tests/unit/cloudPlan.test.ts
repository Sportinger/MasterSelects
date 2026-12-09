// @vitest-environment node
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOUD_PLAN_ENTITLEMENT, CLOUD_PLAN_NEEDED_FOR, hasCloudPlan, planNeeded } from '../../functions/lib/cloudPlan';
import type { AppD1Database } from '../../functions/lib/env';
import { CLOUD_MEDIA_KINDS } from '../../src/collab/media/cloudFormat';
import { addUsers, d1, givePlan } from './support/cloudStorageDb';

const NOW = new Date('2026-12-15T10:00:00Z');

describe('which media in the cloud need a plan', () => {
  it('needs a plan for originals only today; "media" covers every kind, null none', () => {
    expect(CLOUD_PLAN_NEEDED_FOR).toBe('originals');
    expect(CLOUD_MEDIA_KINDS.filter(kind => planNeeded(kind))).toEqual(['original']);
    expect(CLOUD_MEDIA_KINDS.every(kind => planNeeded(kind, 'media'))).toBe(true);
    expect(CLOUD_MEDIA_KINDS.some(kind => planNeeded(kind, null))).toBe(false);
  });
});

describe('the plan of the paying person', () => {
  let db: AppD1Database, sqlite: DatabaseSync;
  beforeEach(() => { ({ db, sqlite } = d1()); addUsers(sqlite, 'ann', 'bob'); });
  const plan = (status: string, end: string | null, plan_id = 'pro') => givePlan(sqlite, 'ann', { plan_id, status, current_period_end: end });

  it.each([
    ['an active paid plan', () => plan('active', null), true],
    ['a trialing paid plan', () => plan('trialing', null), true],
    ['the free plan, even active', () => plan('active', '2027-01-15T00:00:00.000Z', 'free'), false],
    ['a cancelled plan until the end of the period paid for', () => plan('canceled', '2026-12-31T00:00:00.000Z'), true],
    ['a cancelled plan the webhook already wrote as free, until its period ends', () => plan('canceled', '2026-12-31T00:00:00.000Z', 'free'), true],
    ['a cancelled plan whose period ended', () => plan('canceled', '2026-12-01T00:00:00.000Z'), false],
    ['a past due plan, even inside its period (that period is not paid)', () => plan('past_due', '2026-12-31T00:00:00.000Z'), false],
    ['a past due plan whose period ended', () => plan('past_due', '2026-12-14T00:00:00.000Z'), false],
    ['a cancelled plan without a period end', () => plan('canceled', null), false],
    ['no subscription at all', () => {}, false],
  ])('counts %s: %s', async (_name, setUp, expected) => {
    setUp();
    expect(await hasCloudPlan(db, 'ann', NOW)).toBe(expected);
    // Someone else's plan never counts.
    expect(await hasCloudPlan(db, 'bob', NOW)).toBe(false);
  });

  it('counts the entitlement cloud_originals with a true value, and nothing for a missing payer', async () => {
    const grant = (user: string, value: string) => sqlite.prepare("INSERT INTO entitlements (user_id, feature_key, value, source) VALUES (?, ?, ?, 'test')")
      .run(user, CLOUD_PLAN_ENTITLEMENT, value);
    grant('ann', 'true');
    grant('bob', 'false');
    expect(await hasCloudPlan(db, 'ann', NOW)).toBe(true);
    expect(await hasCloudPlan(db, 'bob', NOW)).toBe(false);
    expect(await hasCloudPlan(db, null, NOW)).toBe(false);
    expect(await hasCloudPlan(db, undefined, NOW)).toBe(false);
  });

  it('counts a database it cannot read as no plan, and says so', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const broken = { prepare: () => { throw new Error('D1 down'); } } as unknown as AppD1Database;
    expect(await hasCloudPlan(broken, 'ann', NOW)).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('counts as none'), expect.any(Error));
    warn.mockRestore();
  });
});
