import type { AppD1Database } from './env';
import { productFailureDiagnosticTrafficSql } from './diagnosticTraffic';
import { loadErrorGroups } from './diagnosticErrorGroups';

const WEEK = 7 * 86_400_000;
const MAX_DELTA = 64;
const MAX_GROUPS = 500;

interface Anchor {
  position: number;
  id: string;
}

interface Cursor {
  position: number;
  anchor: string;
  start: number;
  overflow: boolean;
}

// D1 inserts may commit out of timestamp order, including multiple rows in a millisecond.
// Anchor the rowid in the event id. A missing/reassigned row after cleanup or a rebuild
// must force a fresh snapshot. No event identifiers travel in query strings.
async function anchorId(id: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id));
  return Array.from(new Uint8Array(digest, 0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
}

function decodeCursor(value: string | null, start: number): Cursor | null {
  const match = /^v1\.(\d{1,16})\.([0-9a-f]{32})\.(\d{13})\.([01])$/.exec(value ?? '');
  if (!match) return null;
  const position = Number(match[1]);
  const previous = Number(match[3]);
  if (!Number.isSafeInteger(position) || previous > start || start - previous > WEEK) return null;
  return { position, anchor: match[2], start: previous, overflow: match[4] === '1' };
}

async function changedGroups(db: AppD1Database, previous: Cursor, through: number, start: string) {
  const changed = new Set<string>();
  const condition = `kind = 'client_runtime' AND fingerprint IS NOT NULL AND ${productFailureDiagnosticTrafficSql}`;
  if (through > previous.position) {
    // Force a primary-key range here. The kind/received_at index would revisit the whole week.
    const rows = await db.prepare(`SELECT DISTINCT fingerprint FROM app_diagnostic_events NOT INDEXED
      WHERE rowid > ? AND rowid <= ? AND received_at >= ? AND ${condition} LIMIT ?`)
      .bind(previous.position, through, start, MAX_DELTA + 1).all<{ fingerprint: string }>();
    for (const row of rows.results) changed.add(row.fingerprint);
  }
  const oldStart = new Date(previous.start).toISOString();
  if (oldStart < start) {
    // Recount groups whose oldest observations rolled out even if no new reports arrived.
    const expired = await db.prepare(`SELECT DISTINCT fingerprint FROM app_diagnostic_events
      INDEXED BY idx_app_diagnostics_kind_received
      WHERE received_at >= ? AND received_at < ? AND rowid <= ? AND ${condition} LIMIT ?`)
      .bind(oldStart, start, previous.position, MAX_DELTA + 1).all<{ fingerprint: string }>();
    for (const row of expired.results) changed.add(row.fingerprint);
  }
  return [...changed];
}

export async function readRepairFeed(db: AppD1Database, cursor: string | null, cut: string | null, now: number) {
  const start = Math.max(now - WEEK, cut ? Date.parse(cut) : 0);
  const since = new Date(start).toISOString();
  const previous = decodeCursor(cursor, start);
  const head = await db.prepare('SELECT rowid AS position, id FROM app_diagnostic_events ORDER BY rowid DESC LIMIT 1')
    .first<Anchor>();
  const through = head?.position ?? 0;
  const anchor = await anchorId(head?.id ?? '');
  let fingerprints: string[] | undefined;
  if (previous && previous.position <= through) {
    const prior = previous.position === through ? head
      : await db.prepare('SELECT id FROM app_diagnostic_events WHERE rowid = ?')
        .bind(previous.position).first<{ id: string }>();
    if (await anchorId(prior?.id ?? '') === previous.anchor) {
      const changed = await changedGroups(db, previous, through, since);
      // A truncated ranking cannot promote a previously unseen group locally.
      if (!changed.length || (!previous.overflow && changed.length <= MAX_DELTA)) fingerprints = changed;
    }
  }

  const { topErrors7d, recentErrors } = await loadErrorGroups(db, since, {
    fingerprints, through, limit: MAX_GROUPS + 1,
  });
  const overflow = fingerprints ? previous?.overflow : topErrors7d.length > MAX_GROUPS;
  const groups = topErrors7d.slice(0, MAX_GROUPS);
  const present = new Set(groups.map(row => row.fingerprint));
  return {
    schemaVersion: 1,
    generatedAt: new Date(now).toISOString(),
    cursor: `v1.${through}.${anchor}.${start}.${overflow ? 1 : 0}`,
    reset: fingerprints === undefined,
    groups,
    removed: fingerprints?.filter(key => !present.has(key)) ?? [],
    // The collector only needs diagnostic examples. Leave session, account, page and country out.
    samples: recentErrors.filter(row => row.fingerprint && present.has(row.fingerprint)).map(row => ({
      fingerprint: row.fingerprint, occurredAt: row.occurredAt, receivedAt: row.receivedAt,
      stage: row.stage, errorName: row.errorName, appVersion: row.appVersion, buildId: row.buildId,
      sourceRevision: row.sourceRevision, sourceDirty: row.sourceDirty, releaseId: row.releaseId,
      platform: row.platform, browser: row.browser, stack: row.stack, context: row.context,
      breadcrumbs: row.breadcrumbs,
    })),
  };
}
