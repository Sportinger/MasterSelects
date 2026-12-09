import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Error reports used to ignore the privacy switch, Do Not Track and Global Privacy Control, and kept a
// durable device id in localStorage regardless. They now follow the same choice as product analytics and
// carry only the tab's session id (variant B).

const DEVICE_KEY = 'ms.diagnostics.device';
const PREFERENCE_KEY = 'ms.productAnalytics.enabled';

async function freshReporter() {
  vi.resetModules();
  const reporter = await import('../../src/services/diagnostics/diagnosticReporter');
  const privacy = await import('../../src/services/productAnalytics/privacy');
  reporter.installRuntimeDiagnosticReporting();
  return { ...reporter, ...privacy };
}

const sent = (fetchMock: ReturnType<typeof vi.fn>) => fetchMock.mock.calls
  .filter(([url]) => String(url).includes('/api/analytics/diagnostics'))
  .flatMap(([, init]) => JSON.parse(String((init as RequestInit).body)).events as Array<Record<string, unknown>>);

describe('error reports follow the privacy choice', () => {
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

  it('sends a report with only the session id while sharing is on, and deletes a device id of older builds', async () => {
    localStorage.setItem(DEVICE_KEY, 'device:older-build-0001');
    const { reportRuntimeError } = await freshReporter();
    reportRuntimeError({ message: 'shared failure', stage: 'privacy_test' });
    await vi.advanceTimersByTimeAsync(2_000);
    const [event] = sent(fetchMock);
    expect(event.message).toBe('shared failure');
    expect(event.sessionId).toEqual(expect.any(String));
    expect(event).not.toHaveProperty('deviceId');
    expect(localStorage.getItem(DEVICE_KEY)).toBeNull();
  });

  it('sends nothing and removes the stored device id when sharing is switched off', async () => {
    localStorage.setItem(DEVICE_KEY, 'device:existing-0001');
    localStorage.setItem(PREFERENCE_KEY, 'false');
    const { reportRuntimeError } = await freshReporter();
    expect(localStorage.getItem(DEVICE_KEY)).toBeNull();
    reportRuntimeError({ message: 'private failure', stage: 'privacy_test' });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(sent(fetchMock)).toEqual([]);
    expect(localStorage.getItem(DEVICE_KEY)).toBeNull();
  });

  it('drops queued reports when sharing is switched off before they are sent', async () => {
    const { reportRuntimeError, setStoredProductAnalyticsPreference } = await freshReporter();
    reportRuntimeError({ message: 'queued failure', stage: 'privacy_test' });
    setStoredProductAnalyticsPreference(false);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(sent(fetchMock)).toEqual([]);
    expect(localStorage.getItem(DEVICE_KEY)).toBeNull();
  });

  it.each([
    ['Global Privacy Control', { globalPrivacyControl: true }],
    ['Do Not Track', { doNotTrack: '1' }],
  ])('sends nothing under %s', async (_label, signal) => {
    for (const [key, value] of Object.entries(signal)) {
      Object.defineProperty(navigator, key, { configurable: true, value });
    }
    try {
      const { reportRuntimeError } = await freshReporter();
      reportRuntimeError({ message: 'signalled failure', stage: 'privacy_test' });
      await vi.advanceTimersByTimeAsync(2_000);
      expect(sent(fetchMock)).toEqual([]);
      expect(localStorage.getItem(DEVICE_KEY)).toBeNull();
    } finally {
      for (const key of Object.keys(signal)) Reflect.deleteProperty(navigator, key);
    }
  });
});
