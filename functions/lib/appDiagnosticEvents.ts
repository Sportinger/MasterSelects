import { scheduleRepairWake } from './repairWake';
import type { AppContext, AppD1Database, AppD1Statement } from './env';

export const APP_DIAGNOSTICS_RETENTION_DAYS = 90;
const RETENTION_GUARD_KEY = 'app-diagnostics:retention-cleanup';

export type AppDiagnosticPlatform = 'windows' | 'macos' | 'linux' | 'ios' | 'android' | 'other';
export type AppDiagnosticDeviceClass = 'desktop' | 'tablet' | 'mobile';
export type AppDiagnosticBrowser = 'chrome' | 'edge' | 'firefox' | 'safari' | 'other';

/** One row of `app_diagnostic_events` (migrations 0025 + 0027). */
export interface AppDiagnosticEventRecord {
  appVersion: string | null;
  browser: string;
  component: string | null;
  contextJson: string | null;
  country: string | null;
  deviceClass: string;
  deviceId: string | null;
  errorName: string | null;
  failureCode: string | null;
  fingerprint: string | null;
  id: string;
  kind: 'ai_generation' | 'client_runtime';
  message: string | null;
  model: string | null;
  occurredAt: string;
  outcome: string;
  outputType: string | null;
  pagePath: string | null;
  platform: string;
  provider: string | null;
  providerTaskId: string | null;
  receivedAt: string;
  repeatCount: number;
  sessionId: string | null;
  stack: string | null;
  stage: string;
  userAgent: string | null;
  userId: string | null;
}

export function prepareAppDiagnosticEventInsert(
  db: AppD1Database,
  event: AppDiagnosticEventRecord,
): AppD1Statement {
  return db.prepare(
    `INSERT OR IGNORE INTO app_diagnostic_events (
       id, user_id, kind, stage, outcome, failure_code, provider_task_id, component,
       provider, model, output_type, platform, device_class, browser,
       app_version, occurred_at, received_at,
       message, error_name, stack, fingerprint, repeat_count, page_path,
       session_id, device_id, user_agent, country, context_json
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    event.id,
    event.userId,
    event.kind,
    event.stage,
    event.outcome,
    event.failureCode,
    event.providerTaskId,
    event.component,
    event.provider,
    event.model,
    event.outputType,
    event.platform,
    event.deviceClass,
    event.browser,
    event.appVersion,
    event.occurredAt,
    event.receivedAt,
    event.message,
    event.errorName,
    event.stack,
    event.fingerprint,
    event.repeatCount,
    event.pagePath,
    event.sessionId,
    event.deviceId,
    event.userAgent,
    event.country,
    event.contextJson,
  );
}

export interface AppDiagnosticInsertResult {
  written: number;
  failed: number;
}

/** The values the table's CHECK constraints allow (migrations/0025); diagnosticWritersSchema.test.ts compares them. */
export const APP_DIAGNOSTIC_COLUMN_VALUES = {
  browser: ['chrome', 'edge', 'firefox', 'safari', 'other'],
  device_class: ['desktop', 'tablet', 'mobile'],
  kind: ['ai_generation', 'client_runtime'],
  outcome: ['started', 'succeeded', 'failed', 'cancelled'],
  platform: ['windows', 'macos', 'linux', 'ios', 'android', 'other'],
} as const satisfies Record<string, readonly string[]>;

function schemaRejection(event: AppDiagnosticEventRecord): string | null {
  const values: Record<keyof typeof APP_DIAGNOSTIC_COLUMN_VALUES, string> = {
    browser: event.browser, device_class: event.deviceClass, kind: event.kind, outcome: event.outcome, platform: event.platform,
  };
  for (const [column, value] of Object.entries(values)) {
    if (!(APP_DIAGNOSTIC_COLUMN_VALUES[column as keyof typeof values] as readonly string[]).includes(value)) {
      return `${column} '${String(value).slice(0, 40)}' is not allowed`;
    }
  }
  return null;
}

/**
 * Writes diagnostic rows and never throws. `INSERT OR IGNORE` silently skips a row that breaks a CHECK
 * (that is how CSP reports with outcome 'reported' vanished from 30.10. on), so rows are checked against
 * the allowed values first; rejected rows are counted and logged, the rest is written. A D1 batch is one
 * transaction, so if it throws (e.g. a foreign key) every row is written on its own and failures counted.
 */
export async function insertAppDiagnosticEvents(
  db: AppD1Database,
  events: AppDiagnosticEventRecord[],
  context?: AppContext,
): Promise<AppDiagnosticInsertResult> {
  if (events.length === 0) return { written: 0, failed: 0 };
  const result: AppDiagnosticInsertResult = { written: 0, failed: 0 };
  let firstError: unknown = null;
  const valid: AppDiagnosticEventRecord[] = [];
  for (const event of events) {
    const rejection = schemaRejection(event);
    if (rejection) {
      result.failed += 1;
      firstError ??= new Error(`${event.component ?? event.kind}: ${rejection}`);
    } else valid.push(event);
  }
  const committed: AppDiagnosticEventRecord[] = [];
  if (valid.length > 0) {
    try {
      const writes = await db.batch<WriteMetadata>(valid.map(event => prepareAppDiagnosticEventInsert(db, event)));
      committed.push(...valid.filter((_, index) => didInsert(writes[index])));
    } catch {
      await insertRowByRow(db, valid, result, committed, (error) => { firstError ??= error; });
    }
  }
  result.written = committed.length;
  if (context && committed.some(event => event.kind === 'client_runtime' && event.fingerprint
    && event.failureCode !== 'csp_report_only')) {
    scheduleRepairWake(context);
  }
  if (result.failed > 0) {
    const reason = firstError instanceof Error ? firstError.message : String(firstError);
    console.error(`[diagnostics] ${result.failed} of ${events.length} diagnostic rows rejected: ${reason.slice(0, 200)}`);
  }
  return result;
}

// D1 reports ignored inserts in meta.changes. Some local SQLite adapters return
// changes at the top level, or omit metadata entirely.
type WriteMetadata = { meta?: { changes?: number }; changes?: number };
function didInsert(write?: WriteMetadata) {
  return (write?.meta?.changes ?? write?.changes) !== 0;
}

async function insertRowByRow(
  db: AppD1Database,
  events: AppDiagnosticEventRecord[],
  result: AppDiagnosticInsertResult,
  committed: AppDiagnosticEventRecord[],
  onError: (error: unknown) => void,
): Promise<void> {
  for (const event of events) {
    try {
      const write = await prepareAppDiagnosticEventInsert(db, event).run() as WriteMetadata;
      if (didInsert(write)) committed.push(event);
    } catch (error) {
      result.failed += 1;
      onError(error);
    }
  }
}

/** Runs the retention delete at most once per hour across all writers. */
export async function scheduleAppDiagnosticRetentionCleanup(context: AppContext): Promise<void> {
  if (await context.env.KV.get(RETENTION_GUARD_KEY)) return;
  await context.env.KV.put(RETENTION_GUARD_KEY, '1', { expirationTtl: 60 * 60 });
  const cutoff = new Date(Date.now() - APP_DIAGNOSTICS_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await context.env.DB.prepare(
    'DELETE FROM app_diagnostic_events WHERE received_at < ?',
  ).bind(cutoff).run();
}

export function requestCountry(request: Request): string | null {
  const cf = (request as Request & { cf?: { country?: unknown } }).cf;
  const country = typeof cf?.country === 'string' ? cf.country.trim().toUpperCase() : '';
  return /^[A-Z]{2}$/.test(country) ? country : null;
}

export function classifyDiagnosticBrowser(userAgent: string): AppDiagnosticBrowser {
  if (/Edg\//i.test(userAgent)) return 'edge';
  if (/Chrome\/|CriOS\//i.test(userAgent)) return 'chrome';
  if (/Firefox\/|FxiOS\//i.test(userAgent)) return 'firefox';
  if (/Safari\//i.test(userAgent)) return 'safari';
  return 'other';
}

export function classifyDiagnosticDeviceClass(userAgent: string): AppDiagnosticDeviceClass {
  if (/iPad|Tablet|Android(?!.*Mobile)/i.test(userAgent)) return 'tablet';
  if (/Mobile|iPhone|Android/i.test(userAgent)) return 'mobile';
  return 'desktop';
}

export function classifyDiagnosticPlatform(userAgent: string): AppDiagnosticPlatform {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios';
  if (/Android/i.test(userAgent)) return 'android';
  if (/Windows/i.test(userAgent)) return 'windows';
  if (/Macintosh|Mac OS X/i.test(userAgent)) return 'macos';
  if (/Linux|X11/i.test(userAgent)) return 'linux';
  return 'other';
}
