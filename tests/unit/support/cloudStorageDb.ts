import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { AppD1Database } from '../../../functions/lib/env';

/** The real migrations in SQLite behind the D1 interface, so the charge runs through the real spendCredits. */
export const CLOUD_MIGRATIONS = ['0030_cloud_projects', '0032_cloud_enforcement', '0033_cloud_media', '0034_cloud_media_traffic'] as const;
/** `cloud`: the cloud migrations this database has, all by default; fewer to test a database that is behind. */
export function d1(cloud: readonly string[] = CLOUD_MIGRATIONS): { db: AppD1Database; sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(':memory:');
  for (const name of ['0001_users_and_auth', '0002_billing_and_subscriptions', '0003_credits_and_usage', '0004_credit_ledger_source_uniques', ...cloud]) {
    sqlite.exec(readFileSync(new URL(`../../../migrations/${name}.sql`, import.meta.url), 'utf8'));
  }
  const db = {
    prepare(sql: string) {
      let values: unknown[] = [];
      const statement = {
        bind(...input: unknown[]) { values = input; return statement; },
        async first() { return sqlite.prepare(sql).get(...(values as never[])) ?? null; },
        async all() { return { results: sqlite.prepare(sql).all(...(values as never[])) }; },
        async run() { const result = sqlite.prepare(sql).run(...(values as never[])); return { meta: { changes: Number(result.changes) } }; },
      };
      return statement;
    },
    async exec(query: string) { sqlite.exec(query); },
    async batch() { throw new Error('not used'); },
  } as unknown as AppD1Database;
  return { db, sqlite };
}


export const addUsers = (sqlite: DatabaseSync, ...users: string[]) => { for (const user of users) sqlite.prepare('INSERT INTO users (id, email) VALUES (?, ?)').run(user, `${user}@test.invalid`); };
export const grantCredits = (sqlite: DatabaseSync, user: string, amount: number) => sqlite.prepare(
  "INSERT INTO credit_ledger (id, user_id, entry_type, amount, balance_after, source, source_id) VALUES (?, ?, 'grant', ?, 0, 'test', ?)",
).run(crypto.randomUUID(), user, amount, crypto.randomUUID());
/** A running paid plan for `user` (functions/lib/cloudPlan.ts): what keeping originals in the cloud needs. */
export const givePlan = (sqlite: DatabaseSync, user: string, plan = { plan_id: 'pro', status: 'active', current_period_end: null as string | null }) => sqlite.prepare(
  'INSERT INTO subscriptions (id, user_id, stripe_subscription_id, plan_id, status, current_period_end) VALUES (?, ?, ?, ?, ?, ?)',
).run(crypto.randomUUID(), user, `sub_${crypto.randomUUID()}`, plan.plan_id, plan.status, plan.current_period_end);
