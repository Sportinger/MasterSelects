import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// A logged error with a details object reached the error ledger with the object's `name` (a file name) as the
// error name and nothing after "Generation incomplete:": the details that would explain it were lost, and a
// user's file name grouped the report. Only an error's name is an error name.

const sent = (fetchMock: ReturnType<typeof vi.fn>) => fetchMock.mock.calls
  .filter(([url]) => String(url).includes('/api/analytics/diagnostics'))
  .flatMap(([, init]) => JSON.parse(String((init as RequestInit).body)).events as Array<Record<string, unknown>>);

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  fetchMock = vi.fn(async () => new Response('{}', { status: 202 }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

async function logError(message: string, data: unknown) {
  vi.resetModules();
  const reporter = await import('../../src/services/diagnostics/diagnosticReporter');
  const { Logger } = await import('../../src/services/logger');
  reporter.installRuntimeDiagnosticReporting();
  Logger.create('Proxy').error(message, data);
  await vi.advanceTimersByTimeAsync(2_000);
  return sent(fetchMock).find(event => event.stage === 'logger_error');
}

it('does not take the name of a details object as the error name', async () => {
  const event = await logError('Generation incomplete:', { name: 'Holiday 2026.mp4', frameCount: 3 });
  expect(event).toBeDefined();
  expect(JSON.stringify(event?.errorName ?? null)).not.toContain('Holiday');
});

it('keeps the name and message of a logged error', async () => {
  const event = await logError('Export failed', new TypeError('bad frame'));
  expect(event).toMatchObject({ errorName: 'TypeError', message: 'Export failed: bad frame' });
});
