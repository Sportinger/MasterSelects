import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PresencePeople } from '../../src/components/collab/PresencePeople';
import { connectChat, hearChat, openThread, sendChat, startChat } from '../../src/services/collab/chat';
import type { JsonValue } from '../../src/services/project/repository/contracts';
import { useChatStore } from '../../src/stores/chatStore';
import { COLLAB_IDLE, useCollabStore } from '../../src/stores/collabStore';
import { usePresenceStore, type PresencePerson } from '../../src/stores/presenceStore';

const member = (memberId: string, name: string) => ({ memberId, name, kind: 'person', role: 'edit' });
const person = (device: string, memberId: string, name: string, chat = true) =>
  ({
    id: `${device}/tab`,
    memberId,
    name,
    color: '#f2994a',
    state: { id: 'tab', chat, panel: null, object: null, field: null },
  }) as unknown as PresencePerson;
const ann = member('ann', 'Ann'),
  ben = member('ben', 'Ben'),
  cem = member('cem', 'Cem');
const here = (...people: [string, typeof ann][]) =>
  useCollabStore.setState({
    roomId: 'room',
    deviceId: 'me',
    member: ann as never,
    features: ['chat'],
    room: {
      online: true,
      members: [ann, ...people.map(([, who]) => who)],
      peers: [
        { deviceId: 'me', memberId: 'ann' },
        ...people.map(([deviceId, who]) => ({ deviceId, memberId: who.memberId })),
      ],
    } as never,
  });
const says = (id: string, text: string, to = 'ann') =>
  ({ chat: { messages: [{ id, at: 1, text, to, audience: ['ann', 'ben'] }] } }) as unknown as JsonValue & {
    chat: JsonValue;
  };
let sent: { to: string; chat: { messages?: { id: string; text: string }[]; has?: string[] } }[] = [],
  stop = (): void => {};
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  localStorage.clear();
  sent = [];
  connectChat(
    () =>
      ({
        session: { follower: null },
        signal: (to: string, data: JsonValue) => {
          sent.push({ to, ...(data as object) } as never);
        },
      }) as never,
  );
  here(['b1', ben]);
  usePresenceStore.setState({ people: [person('b1', 'ben', 'Ben')] });
  stop = startChat();
});
afterEach(() => {
  cleanup();
  stop();
  connectChat(() => null);
  vi.useRealTimers();
  useCollabStore.setState({ ...COLLAB_IDLE, features: [] });
  usePresenceStore.setState({ people: [] });
});
const quietDev = { unreadCount: 0, openUnread: () => {}, markMessagesSeen: () => {} };
const texts = () => sent.flatMap(({ to, chat }) => (chat.messages ?? []).map(({ text }) => `${to}: ${text}`));

it('sends a private message only to that person and repeats it until it is confirmed', async () => {
  here(['b1', ben], ['c1', cem]);
  usePresenceStore.setState({ people: [person('b1', 'ben', 'Ben'), person('c1', 'cem', 'Cem')] });
  await sendChat('ben', ' hello ');
  expect(texts()).toEqual(['b1: hello']);
  await vi.advanceTimersByTimeAsync(13_000);
  expect(texts()).toEqual(['b1: hello', 'b1: hello']);
  hearChat('b1', { chat: { has: [useChatStore.getState().messages[0]!.id] } });
  await vi.advanceTimersByTimeAsync(30_000);
  expect(texts()).toHaveLength(2);
});
it('reaches people who were away, also after a reload, but nobody who joined later', async () => {
  useCollabStore.setState(state => ({ room: { ...state.room!, peers: [{ deviceId: 'me', memberId: 'ann' }] } }));
  usePresenceStore.setState({ people: [] });
  await sendChat('all', 'lunch?');
  expect(sent).toEqual([]);
  stop();
  stop = startChat();
  expect(useChatStore.getState().messages.map(message => message.text)).toEqual(['lunch?']);
  here(['b1', ben], ['c1', cem]);
  usePresenceStore.setState({ people: [person('b1', 'ben', 'Ben'), person('c1', 'cem', 'Cem')] });
  expect(texts()).toEqual(['b1: lunch?']);
});
it('never sends to editors that do not know chat', async () => {
  usePresenceStore.setState({ people: [person('b1', 'ben', 'Ben', false)] });
  await sendChat('all', 'hi');
  await vi.advanceTimersByTimeAsync(5000);
  expect(sent).toEqual([]);
});
it('takes a message once, names the sender by the device and ignores strangers', () => {
  hearChat('b1', says('1', 'one'));
  hearChat('b1', says('1', 'one'));
  hearChat('x', says('2', 'stranger'));
  hearChat('b1', says('3', 'for Cem', 'cem'));
  expect(useChatStore.getState().messages.map(({ text, name }) => `${name}: ${text}`)).toEqual(['Ben: one']);
  expect(sent.filter(({ chat }) => chat.has?.includes('1'))).toHaveLength(2);
});
it('shows a number on the circle; one click opens the chat ready to type, Enter sends and Escape closes', async () => {
  render(<PresencePeople dev={quietDev} />);
  act(() => hearChat('b1', says('1', 'look at the cut')));
  expect(screen.getByText('look at the cut')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Chat with Ben, 1 new' }));
  const field = screen.getByRole('textbox', { name: 'Message Ben' });
  expect(document.activeElement).toBe(field);
  expect(screen.queryByRole('button', { name: /new$/ })).toBeNull();
  fireEvent.change(field, { target: { value: 'nice' } });
  await act(async () => {
    fireEvent.keyDown(field, { key: 'Enter' });
  });
  expect(texts()).toEqual(['b1: nice']);
  expect((field as HTMLTextAreaElement).value).toBe('');
  fireEvent.click(screen.getByRole('button', { name: 'Everyone' }));
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Message everyone' }));
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('textbox')).toBeNull();
  act(() => openThread(null));
});
it('keeps the developer apart from the people in the project', async () => {
  const posted: { message: string; page: string }[] = [];
  const reply = (id: number, sender: string, message: string) => ({ id, sender, message, createdAt: '2026-12-09T02:00:00.000Z' });
  vi.stubGlobal('fetch', async (_url: string, request?: RequestInit) => {
    if (request?.method !== 'POST') return Response.json({ conversationId: 'c', cursor: 1, messages: [] });
    if (posted.length) return Response.json({ error: 'rate_limited', message: 'Please wait a minute.' }, { status: 429 });
    posted.push(JSON.parse(String(request.body)));
    return Response.json({ conversationId: 'c', message: reply(1, 'user', posted[0]!.message) });
  });
  window.history.replaceState(null, '', '/editor?join=room#secret');
  const opened = vi.fn();
  render(<PresencePeople dev={{ ...quietDev, unreadCount: 1, openUnread: opened }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Chat with everyone, 1 new' }));
  expect(opened).toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Everyone' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Message everyone' }), { target: { value: 'for the team' } });
  fireEvent.click(screen.getByRole('button', { name: 'Dev' }));
  const field = screen.getByRole('textbox', { name: 'Message the developer' }) as HTMLTextAreaElement;
  expect(field.value).toBe('');
  expect(screen.getByText(/not to the people in this project/)).toBeTruthy();
  const say = async (value: string) => {
    fireEvent.change(field, { target: { value } });
    await act(async () => {
      fireEvent.keyDown(field, { key: 'Enter' });
      await vi.advanceTimersByTimeAsync(50);
    });
  };
  await say('a question');
  expect(posted.map(({ message, page }) => [message, new URL(page).pathname, page.includes('secret')])).toEqual([
    ['a question', '/editor', false],
  ]);
  expect(texts()).toEqual([]);
  await say('one more');
  expect(screen.getByRole('alert').textContent).toBe('Please wait a minute.');
  expect(field.value).toBe('one more');
  fireEvent.click(screen.getByRole('button', { name: 'Everyone' }));
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('for the team');
  act(() => openThread(null));
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});
