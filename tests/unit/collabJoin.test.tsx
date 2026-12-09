import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CollabHost } from '../../src/components/collab/CollabHost';
import { createRoomKey } from '../../src/collab/room/seal';
import * as joining from '../../src/services/collab/joinProject';
import type { RoomGreeting } from '../../src/services/collab/roomLine';
import { RoomSocket } from '../../src/services/collab/roomSocket';
import { keepInvitation, keptInvitation } from '../../src/services/collab/pendingInvitation';
import { useAccountStore } from '../../src/stores/accountStore';
import { useEngineStore } from '../../src/stores/engineStore';
import { useCollabStore } from '../../src/stores/collabStore';

const storage = vi.hoisted(() => ({ prove: vi.fn(async () => {}) }));
vi.mock('../../src/services/project/core/browserStorageRescue', async load => ({
  ...(await load<object>()),
  proveBrowserStorage: storage.prove,
}));
const roomId = 'a'.repeat(30),
  secret = 'b'.repeat(48),
  key = createRoomKey(),
  link = `https://editor.test/editor?join#join=${roomId}.${secret}.${key}`;
const session = (authenticated: boolean) => ({ authenticated, provider: null }) as never;
const host = () => render(<CollabHost quiet={false} onProjectOpened={() => {}} />);
let answer: object | null = null;
class Line {
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor() {
    if (answer)
      setTimeout(() => {
        this.onopen?.();
        this.onmessage?.({ data: JSON.stringify(answer) });
      }, 10);
  }
  send(): void {}
  close(): void {}
}
beforeEach(() => {
  localStorage.clear();
  answer = null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ sealedRooms: true, features: [] })),
  );
  vi.stubGlobal('WebSocket', Line);
  useAccountStore.setState({ session: session(false), dialog: null, loadAccountState: async () => {} });
  useEngineStore.setState({ engineInitFailed: false });
  useCollabStore.setState({ dialog: null, invitation: null, available: true, features: [] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('offers the sign-in at once and continues with the link afterwards, also in another tab', async () => {
  host();
  act(() => useCollabStore.getState().setDialog('join', link));
  fireEvent.click(screen.getByRole('button', { name: 'Sign in to join' }));
  expect([useAccountStore.getState().dialog, useCollabStore.getState().dialog, keptInvitation()]).toEqual([
    'auth',
    null,
    link,
  ]);
  cleanup();
  useCollabStore.setState({ dialog: null, invitation: null });
  host();
  act(() => useAccountStore.setState({ session: session(true), dialog: 'account' }));
  expect([useAccountStore.getState().dialog, useCollabStore.getState().invitation]).toEqual([null, link]);
  expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  act(() => {});
  expect(keptInvitation()).toBeNull();
});
it('lets a guest join without signing in where the server allows it', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ sealedRooms: true, features: ['guests'] })),
  );
  useCollabStore.setState({ features: ['guests'] });
  host();
  act(() => useCollabStore.getState().setDialog('join', link));
  expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
  expect(screen.getByText(/You join as a guest/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in instead' }));
  expect([useAccountStore.getState().dialog, keptInvitation()]).toEqual(['auth', link]);
});
it('notices on joining that the session has ended', async () => {
  useAccountStore.setState({
    session: session(true),
    loadAccountState: async () => {
      useAccountStore.setState({ session: session(false) });
    },
  });
  host();
  act(() => useCollabStore.getState().setDialog('join', link));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ben' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(await screen.findByRole('button', { name: 'Sign in to join' })).toBeTruthy();
});
it.each([false, true])('says before joining that this browser shows no picture (signed in: %s)', signedIn => {
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { gpu: {} }));
  useAccountStore.setState({ session: session(signedIn) });
  host();
  act(() => useCollabStore.getState().setDialog('join', link));
  expect(screen.queryByRole('note')).toBeNull();
  act(() => useEngineStore.setState({ engineInitFailed: true }));
  expect(screen.getByRole('note').textContent).toContain('cannot show the picture');
});
it('shows how much will be loaded before anything is stored, then asks for the folder right after the click', async () => {
  useAccountStore.setState({ session: session(true) });
  const root = { kind: 'directory', name: 'Films' },
    picker = vi.fn(async (): Promise<unknown> => {
      throw new DOMException('', 'AbortError');
    });
  vi.stubGlobal('showDirectoryPicker', picker);
  vi.stubGlobal('showSaveFilePicker', picker);
  const places: unknown[] = [],
    join = vi.spyOn(joining, 'joinProject').mockImplementation(async (_invitation, _signal, choose) => {
      places.push(
        (await choose!({ files: 12, now: 25 * 1024 * 1024, about: false, playing: 340 * 1024 * 1024 }))?.root,
      );
      throw new Error('Disk full');
    });
  try {
    host();
    act(() => useCollabStore.getState().setDialog('join', link));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ben' } });
    for (const times of [1, 2]) {
      fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
      await screen.findByRole('button', { name: 'Join' });
      expect(['12', '25 MB', '~340 MB'].map(text => screen.getByText(text).tagName)).toEqual([
        'STRONG',
        'STRONG',
        'STRONG',
      ]);
      if (times === 1) {
        fireEvent.change(screen.getByRole('combobox'), { target: { value: 'folder' } });
        fireEvent.click(screen.getByRole('button', { name: 'Join' }));
        await waitFor(() => expect(picker).toHaveBeenCalledOnce());
        picker.mockResolvedValue(root);
        expect(places).toEqual([]);
      }
      fireEvent.click(await screen.findByRole('button', { name: 'Join' }));
      await screen.findByText('Disk full');
    }
    // The second attempt keeps the folder.
    expect(places).toEqual([root, root]);
    expect(picker).toHaveBeenCalledTimes(2);
  } finally {
    join.mockRestore();
  }
});
it('comes back as the same guest with the secret kept in the project', () => {
  const greetings: RoomGreeting[] = [],
    socket = new RoomSocket(
      greeting => {
        greetings.push(greeting);
        return new Line() as never;
      },
      {} as never,
      null,
      'kept-with-project',
    );
  socket.close();
  expect(greetings.map(greeting => greeting.secret)).toEqual(['kept-with-project']);
});
it('keeps a link for an hour at most', () => {
  vi.useFakeTimers();
  keepInvitation(link);
  vi.advanceTimersByTime(61 * 60 * 1000);
  expect([keptInvitation(), localStorage.length]).toEqual([null, 0]);
});
it.each([
  ['the server', null, 'sharing server did not let this browser in'],
  ['a person', { type: 'room', mode: 'device', host: null, members: [], peers: [] }, 'Nobody has this project open'],
  [
    'the line',
    { type: 'room', mode: 'device', host: 'other', members: [], peers: [] },
    'no connection to it came about',
    60_100,
  ],
])('names %s as the missing part', async (_part, message, text, after = 20_100) => {
  vi.useFakeTimers();
  answer = message;
  vi.stubGlobal(
    'RTCPeerConnection',
    class {
      createDataChannel() {
        return {};
      }
      createOffer() {
        return new Promise(() => {});
      }
      close() {}
    },
  );
  const failed = expect(joining.joinProject({ roomId, secret, key })).rejects.toThrow(text);
  await vi.advanceTimersByTimeAsync(after as number);
  await failed;
});
it('says in plain words that an in-app browser cannot keep a project, and puts the invitation back for its menu', async () => {
  const here = `${window.location.origin}/m?join#join=${roomId}.${secret}.${key}`,
    copy = vi.fn(async () => {}),
    join = vi.spyOn(joining, 'joinProject');
  vi.stubGlobal('navigator', {
    clipboard: { writeText: copy },
    gpu: {},
    platform: 'Linux',
    maxTouchPoints: 5,
    userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) Chrome/140 Telegram-Android/12',
  });
  storage.prove.mockRejectedValueOnce(
    new DOMException('The operation failed for an unknown transient reason (e.g. out of memory).', 'UnknownError'),
  );
  useAccountStore.setState({ session: session(true) });
  host();
  act(() => useCollabStore.getState().setDialog('join', here));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ben' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect((await screen.findByRole('alert')).textContent).toBe(
    'This in-app browser cannot keep a project. Open the link in Chrome or Safari.',
  );
  expect(join).not.toHaveBeenCalled();
  expect(window.location.href).toBe(here);
  expect(screen.getByRole('link', { name: 'Open in browser' }).getAttribute('href')).toBe(
    `${here.replace(/^http:/, 'intent:')}#Intent;scheme=http;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
  await screen.findByRole('button', { name: 'Copied' });
  expect(copy).toHaveBeenCalledWith(here);
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(window.location.href).not.toContain('#join=');
  join.mockRestore();
});
