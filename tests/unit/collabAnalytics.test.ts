import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppContext, AppD1Database, AppD1Statement } from '../../functions/lib/env';

// The approved list (Roman, 9 Dec 2026). A new field here needs a new approval, never a room, key, name or text.
const APPROVED: Record<string, Record<string, readonly (string | number)[] | 'count'>> = {
  collab_project_shared: { room: ['cloud', 'lan'] },
  collab_joined: { as: ['guest', 'account'], line: ['direct', 'relay', 'lan', 'alone'] },
  collab_chat_opened: { tab: ['everyone', 'person', 'dev'] },
  collab_messages_sent: { tab: ['everyone', 'person', 'dev'], count: 'count' },
  collab_original_fetched: {
    size: ['under_10mb', '10_100mb', '100mb_1gb', 'over_1gb'],
    line: ['direct', 'relay'],
    outcome: ['done', 'failed', 'cancelled'],
  },
};

let fetchMock: ReturnType<typeof vi.fn>;
let stored: Record<string, string>;
let navigatorStub: Record<string, unknown>;

async function load() {
  const counts = await import('../../src/services/collab/collabAnalytics');
  const { productAnalytics } = await import('../../src/services/productAnalytics');
  const sent = async () => {
    counts.flushCollabCountsForTest();
    await productAnalytics.flush();
    return fetchMock.mock.calls.flatMap(([, init]) => JSON.parse(String((init as RequestInit).body)).events as { name: string; properties: Record<string, unknown> }[]);
  };
  const everything = () => {
    counts.countProjectShared('cloud');
    counts.countJoined('guest', 'relay');
    counts.countChatOpened('dev');
    counts.countMessageSent('person');
    counts.countMessageSent('person');
    counts.countMessageSent('dev');
    counts.countOriginalFetched(250 * 1024 * 1024, 'done', 'direct');
    counts.countOriginalFetched(3 * 1024 * 1024, 'failed');
  };
  return { counts, sent, everything };
}

beforeEach(() => {
  vi.resetModules();
  stored = {};
  vi.stubGlobal('localStorage', { getItem: (key: string) => stored[key] ?? null, setItem: (key: string, value: string) => { stored[key] = value; }, removeItem: (key: string) => { delete stored[key]; } });
  navigatorStub = { doNotTrack: '0' };
  vi.stubGlobal('navigator', navigatorStub);
  fetchMock = vi.fn(async () => ({ ok: true, status: 202 }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('collaboration usage counts', () => {
  it('sends only the approved fields and values', async () => {
    const { sent, everything } = await load();
    everything();
    const events = await sent();
    expect(events.map(event => event.name).toSorted()).toEqual([
      'collab_chat_opened', 'collab_joined', 'collab_messages_sent', 'collab_messages_sent',
      'collab_original_fetched', 'collab_original_fetched', 'collab_project_shared',
    ]);
    for (const { name, properties } of events) {
      const allowed = APPROVED[name]!;
      for (const [key, value] of Object.entries(properties)) {
        const rule = allowed[key];
        expect(rule, `${name}.${key} is not approved`).toBeDefined();
        if (rule === 'count') expect(Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 500).toBe(true);
        else expect(rule).toContain(value);
      }
    }
    const messages = events.filter(event => event.name === 'collab_messages_sent').map(event => event.properties);
    expect(messages).toContainEqual({ tab: 'person', count: 2 });
    expect(messages).toContainEqual({ tab: 'dev', count: 1 });
    const originals = events.filter(event => event.name === 'collab_original_fetched').map(event => event.properties);
    expect(originals).toContainEqual({ size: '100mb_1gb', outcome: 'done', line: 'direct' });
    expect(originals).toContainEqual({ size: 'under_10mb', outcome: 'failed' });
  });

  it('the catalog allows exactly the approved fields, so nobody can add a room ID later', async () => {
    const { PRODUCT_ANALYTICS_EVENT_DEFINITIONS, sanitizeProductAnalyticsProperties } = await import('../../src/services/productAnalytics/catalog');
    for (const [name, fields] of Object.entries(APPROVED)) {
      const definition = PRODUCT_ANALYTICS_EVENT_DEFINITIONS[name as keyof typeof PRODUCT_ANALYTICS_EVENT_DEFINITIONS];
      expect(Object.keys(definition.properties).toSorted()).toEqual(Object.keys(fields).toSorted());
    }
    expect(Object.keys(PRODUCT_ANALYTICS_EVENT_DEFINITIONS).filter(name => name.startsWith('collab_')).toSorted()).toEqual(Object.keys(APPROVED).toSorted());
    expect(sanitizeProductAnalyticsProperties('collab_joined', { as: 'guest', line: 'direct', roomId: 'room-1', name: 'Ann', key: 'k' })).toEqual({ as: 'guest', line: 'direct' });
  });

  it('sends nothing when the person turned analytics off', async () => {
    stored['ms.productAnalytics.enabled'] = 'false';
    const { sent, everything } = await load();
    everything();
    expect(await sent()).toEqual([]);
  });

  it.each([['Do Not Track', { doNotTrack: '1' }], ['Global Privacy Control', { globalPrivacyControl: true }]])('sends nothing with %s', async (_, signal) => {
    Object.assign(navigatorStub, signal);
    const { sent, everything } = await load();
    everything();
    expect(await sent()).toEqual([]);
  });
});

describe('collaboration counts on the server', () => {
  it('drops a room ID, name or text that a client adds', async () => {
    const { onRequest } = await import('../../functions/api/analytics/events');
    const rows: unknown[][] = [];
    const statement = (): AppD1Statement => {
      const self: AppD1Statement = { bind: vi.fn((...values: unknown[]) => { rows.push(values); return self; }), all: vi.fn(async () => ({ results: [] })), first: vi.fn(async () => null), raw: vi.fn(async () => []), run: vi.fn(async () => ({})) };
      return self;
    };
    const db: AppD1Database = { batch: vi.fn(async () => []), exec: vi.fn(async () => ({})), prepare: vi.fn(statement) };
    const context = {
      data: {}, env: { DB: db, KV: { delete: vi.fn(), get: vi.fn(async () => '1'), list: vi.fn(), put: vi.fn() }, MEDIA: {} }, next: vi.fn(), params: {}, waitUntil: vi.fn(),
      request: new Request('https://masterselects.com/api/analytics/events', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://masterselects.com' },
        body: JSON.stringify({ events: [{ id: 'event:12345678', sessionId: 'session:12345678', name: 'collab_messages_sent', occurredAt: new Date().toISOString(), properties: { tab: 'dev', count: 3, roomId: 'room-1', text: 'hello' } }] }),
      }),
    } as unknown as AppContext;
    const response = await onRequest(context);
    expect(response.status).toBe(202);
    const insert = rows.find(values => values.some(value => typeof value === 'string' && value.includes('"tab"')))!;
    expect(JSON.parse(String(insert.find(value => typeof value === 'string' && value.includes('"tab"'))))).toEqual({ count: 3, tab: 'dev' });
  });
});
