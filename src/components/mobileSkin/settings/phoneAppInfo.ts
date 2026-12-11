// App version, update check and a short, sanitized diagnostics report for the phone Settings sheet.
// The update check is the shared one of the workspace bar brand (services/appUpdate): it compares the loaded
// build with the server's /build-info.json, and a version it finds also lights the top bar's Update button
// and every other open tab. A build without that file (the dev server) says so instead of claiming to be current.

import { APP_VERSION } from '../../../version';
import { APP_RELEASE_ID, APP_SOURCE_REVISION } from '../../../services/appBuild';
import { getAppUpdateChecker, type AppUpdateCheckOutcome, type AppUpdateChecker } from '../../../services/appUpdate/appUpdateCheck';
import { Logger, type LogEntry } from '../../../services/logger';
import type { PhoneRuntimeStatus } from '../contracts';
import { fillText, msg, t, type TextParams } from '../../../i18n';

/** Translates for the screen (`t`) or keeps English for the copied report (`fillText`). */
type Say = (text: string, params?: TextParams) => string;

export type PhoneUpdateState =
  | { kind: 'current'; message: string }
  | { kind: 'available'; message: string; serverVersion: string }
  | { kind: 'unknown'; message: string };

export function describePhoneBuild(say: Say = t): string {
  const revision = APP_SOURCE_REVISION ? ` · ${APP_SOURCE_REVISION.slice(0, 7)}` : '';
  return say(APP_RELEASE_ID ? msg('Version {version}{revision}') : msg('Version {version}{revision} · local build'), { version: APP_VERSION, revision });
}

/** Phone wording for the answer of the shared update check. */
export function describePhoneUpdateOutcome(outcome: AppUpdateCheckOutcome, loadedVersion: string = APP_VERSION): PhoneUpdateState {
  if (outcome.kind === 'current') return { kind: 'current', message: t('You have the latest version ({version}).', { version: loadedVersion }) };
  if (outcome.kind === 'available') {
    return {
      kind: 'available',
      message: t('Version {version} is ready. Reload to update; your project is saved first.', { version: outcome.version }),
      serverVersion: outcome.version,
    };
  }
  if (outcome.kind === 'disabled') return { kind: 'unknown', message: t('Update checks are off in this browser.') };
  return outcome.cause === 'no-build-info'
    ? { kind: 'unknown', message: t('This build cannot check for updates (no build info on the server).') }
    : { kind: 'unknown', message: t('The update check needs a connection. Try again when you are online.') };
}

/** Checks right away, past the background check's pause (a check that is already running is shared). */
export async function checkPhoneAppUpdate(checker: Pick<AppUpdateChecker, 'checkNow'> = getAppUpdateChecker()): Promise<PhoneUpdateState> {
  return describePhoneUpdateOutcome(await checker.checkNow());
}

/** Strips query strings, tokens and long ids so a diagnostics line can be shared safely. */
export function sanitizePhoneLogLine(text: string): string {
  return text
    .replace(/(https?:\/\/[^\s?#]+)[?#][^\s]*/g, '$1')
    .replace(/\b(Bearer|token|key)[=:\s]+[^\s,;]+/gi, '$1 [hidden]')
    .replace(/\b[a-f0-9]{24,}\b/gi, '[id]')
    .slice(0, 200);
}

/** `rows` stay English for the copied report; `shown` is the same table in the interface language. */
export interface PhoneDiagnostics { rows: Array<[string, string]>; shown: Array<[string, string]>; errors: string[] }

interface StorageFacts { usageMb: number; quotaMb: number; persisted: boolean }

async function storageFacts(): Promise<StorageFacts | null> {
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (!estimate?.quota) return null;
    const persisted = await navigator.storage.persisted?.().catch(() => false);
    const mb = (value: number | undefined) => Math.round((value ?? 0) / 1_048_576);
    return { usageMb: mb(estimate.usage), quotaMb: mb(estimate.quota), persisted: persisted === true };
  } catch {
    return null;
  }
}

function storageRow(facts: StorageFacts | null, say: Say): string {
  if (!facts) return say(msg('Unknown'));
  const text = facts.persisted ? msg('{usage} MB of {quota} MB · kept by the browser') : msg('{usage} MB of {quota} MB · the browser may clear it');
  return say(text, { usage: facts.usageMb, quota: facts.quotaMb });
}

export async function collectPhoneDiagnostics(status: PhoneRuntimeStatus, entries: readonly LogEntry[] = Logger.errors()): Promise<PhoneDiagnostics> {
  const storage = await storageFacts();
  const gpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
  const encoder = typeof VideoEncoder === 'function';
  const table = (say: Say): Array<[string, string]> => [
    [say(msg('App')), describePhoneBuild(say)],
    [say(msg('Preview engine')), status.engineError
      ? say(msg('Problem: {error}'), { error: sanitizePhoneLogLine(status.engineError) })
      : say(status.engineReady ? msg('Ready') : msg('Starting'))],
    [say(msg('WebGPU')), say(gpu ? msg('Available') : msg('Not available'))],
    [say(msg('Video encoder')), say(encoder ? msg('Available') : msg('Not available'))],
    [say(msg('Storage')), storageRow(storage, say)],
    [say(msg('Screen')), `${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio}x`],
    [say(msg('Errors this session')), String(entries.length)],
  ];
  const errors = entries.slice(-5).map((entry) => sanitizePhoneLogLine(`${entry.module}: ${entry.message}`));
  return { rows: table(fillText), shown: table(t), errors };
}

export function formatPhoneDiagnostics(diagnostics: PhoneDiagnostics): string {
  return [
    ...diagnostics.rows.map(([label, value]) => `${label}: ${value}`),
    ...(diagnostics.errors.length ? ['Recent errors:', ...diagnostics.errors.map((line) => `- ${line}`)] : []),
  ].join('\n');
}
