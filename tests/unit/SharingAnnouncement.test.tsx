import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.unmock('../../src/stores/mediaStore');
vi.unmock('../../src/services/fileSystemService');

import { onRequest as announcement } from '../../functions/api/collab/announcement';
import { onRequest as status } from '../../functions/api/collab/status';
import type { AppContext } from '../../functions/lib/env';
import { SharingAnnouncement } from '../../src/components/collab/SharingAnnouncement';
import { useAccountStore } from '../../src/stores/accountStore';
import { useCollabStore } from '../../src/stores/collabStore';
import { useTimelineStore } from '../../src/stores/timeline';

const card = () => screen.queryByLabelText('New: edit together'), wait = (ms = 3000) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const signIn = (authenticated: boolean) => useAccountStore.setState({ session: { authenticated } as never, dialog: null });
/** Only calls about sharing count: the logger sends its own in the background. */
const post = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}'));
beforeEach(() => {
  vi.useFakeTimers(); localStorage.clear(); post.mockClear(); vi.stubGlobal('fetch', (url: string, init?: RequestInit) => url.startsWith('/api/collab/') ? post(url, init) : Promise.resolve(new Response('{}'))); signIn(false);
  useCollabStore.setState({ available: true, announced: null, roomId: null, dialog: null }); useTimelineStore.setState({ isPlaying: false, isExporting: false });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('appears once, takes no focus, and is gone for good after closing', async () => {
  const view = render(<SharingAnnouncement quiet />); expect(card()).toBeNull();
  await wait(); expect(card()).not.toBeNull(); expect(document.activeElement).toBe(document.body);
  fireEvent.click(screen.getByLabelText('Dismiss'), { detail: 1 }); expect(card()).toBeNull();
  view.unmount(); render(<SharingAnnouncement quiet />); await wait(); expect(card()).toBeNull();
});
it('closes with Escape, and counts as seen after ten seconds', async () => {
  const first = render(<SharingAnnouncement quiet />); await wait(); fireEvent.keyDown(window, { key: 'Escape' }); expect(card()).toBeNull();
  first.unmount(); localStorage.clear();
  const second = render(<SharingAnnouncement quiet />); await wait(); await wait(10_000); expect(card()).not.toBeNull();
  second.unmount(); render(<SharingAnnouncement quiet />); await wait(); expect(card()).toBeNull();
});
it.each([
  ['sharing is off', () => useCollabStore.setState({ available: false })],
  ['the account has seen it on another device', () => useCollabStore.setState({ announced: true })],
  ['the project is already shared', () => useCollabStore.setState({ roomId: 'room' })],
  ['something plays', () => useTimelineStore.setState({ isPlaying: true })],
  ['an export runs', () => useTimelineStore.setState({ isExporting: true })],
])('stays away while %s', async (_, prepare) => { prepare(); render(<SharingAnnouncement quiet />); await wait(60_000); expect(card()).toBeNull(); });
it('stays away while something else asks for attention', async () => { render(<SharingAnnouncement quiet={false} />); await wait(60_000); expect(card()).toBeNull(); });
it('leads to signing in, or to sharing with an account, and is kept with the account', async () => {
  const guest = render(<SharingAnnouncement quiet />); await wait(); fireEvent.click(screen.getByText('Sign in to share'));
  expect(useAccountStore.getState().dialog).toBe('auth'); expect(post).not.toHaveBeenCalled(); guest.unmount();
  localStorage.clear(); signIn(true); useCollabStore.setState({ announced: false });
  render(<SharingAnnouncement quiet />); await wait(); fireEvent.click(screen.getByText('Share this project'));
  expect(useCollabStore.getState().dialog).toBe('share'); expect(post).toHaveBeenCalledExactlyOnceWith('/api/collab/announcement', { method: 'POST' });
});
it('remembers per account on the server, only for requests from the editor itself', async () => {
  const kept = new Map<string, string>(), env = { COLLAB_ROOM: {}, COLLAB_SHARING: 'on', KV: { get: async (key: string) => kept.get(key) ?? null, put: async (key: string, value: string) => { kept.set(key, value); } } };
  const call = async (route: typeof status, method: string, user: string | null, origin = 'https://editor.test') =>
    (await route({ request: new Request('https://editor.test/api', { method, headers: { Origin: origin } }), env, data: { user: user ? { id: user } : null } } as unknown as AppContext)).json();
  expect(await call(status, 'GET', 'ann')).toEqual({ sealedRooms: true, features: [], announced: false });
  await call(announcement, 'POST', 'ann', 'https://elsewhere.test'); expect(kept.size).toBe(0);
  await call(announcement, 'POST', 'ann');
  expect([await call(status, 'GET', 'ann'), await call(status, 'GET', 'ben'), await call(status, 'GET', null)]).toEqual([{ sealedRooms: true, features: [], announced: true }, { sealedRooms: true, features: [], announced: false }, { sealedRooms: true, features: [] }]);
});
