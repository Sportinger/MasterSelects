import { beforeEach, expect, it, vi } from 'vitest';
import { onRequest as room } from '../../functions/api/collab/rooms/[id]';
import { onRequest as status } from '../../functions/api/collab/status';
import type { AppContext } from '../../functions/lib/env';
import { announcedLater, readCollabFeatures } from '../../src/collab/features';
import { COLLAB_SUBPROTOCOL } from '../../src/collab/room/roomProtocol';
import { inviteToProject } from '../../src/services/collab/editorCollab';
import { joinProject } from '../../src/services/collab/joinProject';
import { fetchSharingStatus } from '../../src/services/collab/roomSocket';
import { giveCue, setShowOutput, tickShowOutput } from '../../src/services/collab/showOutput';
import { otherDevices } from '../../src/services/collab/stage/renderDevice';
import { answerExport } from '../../src/services/collab/stage/sharedExport';
import { useCollabStore } from '../../src/stores/collabStore';
import { usePresenceStore } from '../../src/stores/presenceStore';

const context = (env: object, headers: Record<string, string> = {}) =>
  ({
    request: new Request('https://editor.test/api', { headers: { Origin: 'https://editor.test', ...headers } }),
    env,
    params: { id: 'a'.repeat(30) },
    data: { user: null },
  }) as unknown as AppContext;
beforeEach(() => {
  localStorage.clear();
  useCollabStore.setState({ features: [] });
});

it('does not announce cloud storage as in the works before its prices are confirmed', () => {
  expect(announcedLater([])).not.toContain('cloud');
  expect(announcedLater(['review'])).toContain('show');
  expect(announcedLater(['review'])).not.toContain('review');
  expect(readCollabFeatures('cloud')).toEqual(['cloud']);
});
it('reads only known parts', () => {
  expect(readCollabFeatures(' show, review,other')).toEqual(['review', 'show']);
  expect(readCollabFeatures(undefined)).toEqual([]);
});
it('follows the server and keeps its last answer for a network without internet', async () => {
  const answer = vi.fn(async () =>
    status(context({ COLLAB_ROOM: {}, COLLAB_SHARING: 'on', COLLAB_FEATURES: 'network' })),
  );
  vi.stubGlobal('fetch', answer);
  await fetchSharingStatus();
  expect(useCollabStore.getState().features).toEqual(['network']);
  answer.mockRejectedValue(new Error('offline'));
  await fetchSharingStatus();
  expect(useCollabStore.getState().features).toEqual(['network']);
  expect(localStorage.getItem('ms.collab.features')).toBe('network');
  vi.unstubAllGlobals();
});
it('lets nobody without an account into a room while review links are off', async () => {
  const entered = vi.fn(async () => new Response('in')),
    env = {
      COLLAB_ROOM: { idFromName: () => ({}), get: () => ({ fetch: entered }) },
      COLLAB_SHARING: 'on',
      SESSION_SECRET: 's',
    };
  const hello = { 'Sec-WebSocket-Protocol': `${COLLAB_SUBPROTOCOL}, guest.${'b'.repeat(40)}`, Upgrade: 'websocket' };
  expect((await room(context(env, hello))).status).toBe(403);
  expect(entered).not.toHaveBeenCalled();
  await room(context({ ...env, COLLAB_FEATURES: 'review' }, hello));
  expect(entered).toHaveBeenCalledOnce();
});
it('answers nothing for parts that are off, whoever asks', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('offline');
    }),
  );
  await expect(joinProject({ roomId: 'r', secret: 's', lan: {} as never })).rejects.toThrow(
    'own network is not available yet',
  );
  vi.unstubAllGlobals();
  await expect(inviteToProject('view')).rejects.toThrow();
  expect(
    await answerExport(
      { kind: 'export', job: 'j', composition: 'c', sequence: 0, settings: {} as never },
      true,
      'device',
    ),
  ).toBeNull();
  const person = { memberId: 'b', name: 'Ben', role: 'edit' },
    seen = {
      room: { peers: [{ deviceId: 'd', memberId: 'b' }], members: [person] } as never,
      member: null,
      deviceId: 'me',
    };
  expect(otherDevices(seen)).toEqual([]);
  setShowOutput(true);
  giveCue('go');
  expect([usePresenceStore.getState().output, tickShowOutput()]).toEqual([false, {}]);
  useCollabStore.setState({ features: ['picture'] });
  expect(otherDevices(seen)).toHaveLength(1);
});
