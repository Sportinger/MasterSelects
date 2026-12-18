import { productFailureDiagnosticTrafficSql } from './diagnosticTraffic';
import type { AppD1Database } from './env';

interface RecentErrorRow {
  app_version: string | null;
  browser: string;
  component: string | null;
  context_json: string | null;
  country: string | null;
  device_class: string;
  error_name: string | null;
  failure_code: string | null;
  fingerprint: string | null;
  id: string;
  message: string | null;
  occurred_at: string;
  page_path: string | null;
  platform: string;
  received_at: string;
  repeat_count: number;
  session_id: string | null;
  stack: string | null;
  stage: string;
  user_id: string | null;
}

interface TopErrorRow {
  component: string | null;
  error_name: string | null;
  events: number;
  failure_code: string | null;
  fingerprint: string;
  first_seen: string;
  last_seen: string;
  message: string | null;
  occurrences: number;
  platforms: string | null;
  sessions: number;
  stage: string;
  users: number;
}

export interface DiagnosticBreadcrumb {
  level: string;
  message: string;
  source: string;
  t: string;
}

export interface DiagnosticRecentError {
  appVersion: string | null;
  buildId: string | null;
  sourceRevision: string | null;
  sourceDirty: boolean | null;
  releaseId: string | null;
  breadcrumbs: DiagnosticBreadcrumb[];
  browser: string;
  component: string | null;
  context: Record<string, unknown> | null;
  country: string | null;
  deviceClass: string;
  errorName: string | null;
  failureCode: string | null;
  fingerprint: string | null;
  id: string;
  message: string | null;
  occurredAt: string;
  pagePath: string | null;
  platform: string;
  receivedAt: string;
  repeatCount: number;
  sessionId: string | null;
  signedIn: boolean;
  stack: string | null;
  stage: string;
}

export interface DiagnosticTopError {
  component: string | null;
  errorName: string | null;
  events: number;
  failureCode: string | null;
  fingerprint: string;
  firstSeen: string;
  lastSeen: string;
  message: string | null;
  occurrences: number;
  platforms: string[];
  sessions: number;
  stage: string;
  users: number;
}

const RECENT_ERROR_LIMIT = 30;
const TOP_ERROR_LIMIT = 50;
const RECENT_MESSAGE_LENGTH = 600;
const RECENT_STACK_LENGTH = 1_500;
const RECENT_BREADCRUMBS = 12;
const RECENT_BREADCRUMB_LENGTH = 160;

function asNumber(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function clip(value: string | null, maxLength: number): string | null {
  if (value === null) return null;
  return value.length > maxLength ? `${value.slice(0, maxLength)}…` : value;
}

function parseContext(contextJson: string | null): {
  breadcrumbs: DiagnosticBreadcrumb[];
  context: Record<string, unknown> | null;
} {
  if (!contextJson) return { breadcrumbs: [], context: null };
  try {
    const parsed = JSON.parse(contextJson) as { breadcrumbs?: unknown; context?: unknown };
    const breadcrumbs = Array.isArray(parsed.breadcrumbs)
      ? parsed.breadcrumbs
        .slice(-RECENT_BREADCRUMBS)
        .map((crumb) => {
          const record = (crumb ?? {}) as Record<string, unknown>;
          return {
            level: typeof record.level === 'string' ? record.level : 'INFO',
            message: clip(typeof record.message === 'string' ? record.message : '', RECENT_BREADCRUMB_LENGTH) ?? '',
            source: typeof record.source === 'string' ? record.source : 'console',
            t: typeof record.t === 'string' ? record.t : '',
          };
        })
      : [];
    const context = parsed.context && typeof parsed.context === 'object' && !Array.isArray(parsed.context)
      ? parsed.context as Record<string, unknown>
      : null;
    return { breadcrumbs, context };
  } catch {
    return { breadcrumbs: [], context: null };
  }
}

/** Both consumers use the same exclusions, seven-day counts and sample formatting.
 * With a feed cursor we re-count only the affected fingerprints, never the entire dashboard. */
export async function loadErrorGroups(
  db: AppD1Database,
  since: string,
  options: { recentSince?: string; fingerprints?: string[]; through?: number; limit?: number } = {},
) {
  const keys = options.fingerprints;
  if (keys && !keys.length) return { recentErrors: [], topErrors7d: [] };
  const index = keys ? 'INDEXED BY idx_app_diagnostics_fingerprint' : '';
  const filter = (keys ? `AND fingerprint IN (${keys.map(() => '?').join(',')})` : '')
    + (options.through === undefined ? '' : ' AND rowid <= ?');
  const bindings: (string | number)[] = [...(keys ?? [])];
  if (options.through !== undefined) bindings.push(options.through);
  const [recent, top] = await Promise.all([
    db.prepare(
      `SELECT id, stage, failure_code, component, error_name, message, stack, fingerprint,
              COALESCE(repeat_count, 1) AS repeat_count, page_path, session_id, user_id,
              platform, device_class, browser, app_version, country, occurred_at, received_at, context_json
       FROM app_diagnostic_events ${index}
       WHERE kind = 'client_runtime' AND ${productFailureDiagnosticTrafficSql} AND received_at >= ? ${filter}
       ORDER BY received_at DESC LIMIT ${RECENT_ERROR_LIMIT}`,
    ).bind(options.recentSince ?? since, ...bindings).all<RecentErrorRow>(),
    db.prepare(
      `SELECT fingerprint,
              COUNT(*) AS events,
              SUM(COALESCE(repeat_count, 1)) AS occurrences,
              COUNT(DISTINCT session_id) AS sessions,
              COUNT(DISTINCT user_id) AS users,
              MIN(received_at) AS first_seen,
              MAX(received_at) AS last_seen,
              MAX(stage) AS stage,
              MAX(failure_code) AS failure_code,
              MAX(component) AS component,
              MAX(error_name) AS error_name,
              MAX(message) AS message,
              GROUP_CONCAT(DISTINCT platform) AS platforms
       FROM app_diagnostic_events ${index}
       WHERE kind = 'client_runtime' AND ${productFailureDiagnosticTrafficSql} AND fingerprint IS NOT NULL AND received_at >= ? ${filter}
       GROUP BY fingerprint ORDER BY sessions DESC, occurrences DESC, last_seen DESC, fingerprint ASC LIMIT ?`,
    ).bind(since, ...bindings, options.limit ?? TOP_ERROR_LIMIT).all<TopErrorRow>(),
  ]);
  return {
    recentErrors: recent.results.map((row): DiagnosticRecentError => {
      const parsed = parseContext(row.context_json);
      return {
        appVersion: row.app_version,
        buildId: typeof parsed.context?.buildId === 'string' ? parsed.context.buildId.slice(0, 100) : null,
        sourceRevision: typeof parsed.context?.sourceRevision === 'string' && /^[a-f0-9]{40}$/.test(parsed.context.sourceRevision)
          ? parsed.context.sourceRevision : null,
        sourceDirty: typeof parsed.context?.sourceDirty === 'boolean' ? parsed.context.sourceDirty : null,
        releaseId: typeof parsed.context?.releaseId === 'string' ? parsed.context.releaseId.slice(0, 100) : null,
        breadcrumbs: parsed.breadcrumbs,
        browser: row.browser,
        component: row.component,
        context: parsed.context,
        country: row.country,
        deviceClass: row.device_class,
        errorName: row.error_name,
        failureCode: row.failure_code,
        fingerprint: row.fingerprint,
        id: row.id,
        message: clip(row.message, RECENT_MESSAGE_LENGTH),
        occurredAt: row.occurred_at,
        pagePath: row.page_path,
        platform: row.platform,
        receivedAt: row.received_at,
        repeatCount: asNumber(row.repeat_count) || 1,
        sessionId: row.session_id,
        signedIn: row.user_id !== null,
        stack: clip(row.stack, RECENT_STACK_LENGTH),
        stage: row.stage,
      };
    }),
    topErrors7d: top.results.map((row): DiagnosticTopError => ({
      component: row.component,
      errorName: row.error_name,
      events: asNumber(row.events),
      failureCode: row.failure_code,
      fingerprint: row.fingerprint,
      firstSeen: row.first_seen,
      lastSeen: row.last_seen,
      message: clip(row.message, RECENT_MESSAGE_LENGTH),
      occurrences: asNumber(row.occurrences),
      platforms: row.platforms ? row.platforms.split(',').filter(Boolean) : [],
      sessions: asNumber(row.sessions),
      stage: row.stage,
      users: asNumber(row.users),
    })),
  };
}
