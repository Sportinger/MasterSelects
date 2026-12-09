import { CHAT_IDLE, DEV, EVERYONE, threadOf, useChatStore, type ChatMessage } from '../../stores/chatStore';
import { hasCollabFeature, useCollabStore } from '../../stores/collabStore';
import { usePresenceStore } from '../../stores/presenceStore';
import { Logger } from '../logger';
import type { JsonValue } from '../project/repository/contracts';
import { countChatOpened, type ChatTab } from './collabAnalytics';
import type { getActiveProject } from './editorCollab';
import { isStagePage } from './stage/stageProtocol';

const log = Logger.create('Chat');
const KEY = 'ms.collab.chat.',
  KEPT = 200,
  KEPT_MS = 30 * 24 * 3600_000,
  AGAIN_MS = 10_000,
  LOOK_MS = 3000,
  NEWS_MS = 5000,
  TYPING_MS = 4000,
  TYPING_EVERY_MS = 2500,
  BATCH_CHARS = 12_000;
export const CHAT_CHARS = 2000;
type Sent = Pick<ChatMessage, 'id' | 'at' | 'text' | 'to' | 'audience'>;
type Wire = { messages: Sent[] } | { has: string[] } | { typing: string };
let project: typeof getActiveProject = () => null;
/** The toolbar loads this file at once, the rest of sharing only when it is needed. */
export function connectChat(active: typeof getActiveProject): void {
  project = active;
}
/** When a message last went to a device that has not confirmed it. */
const tried = new Map<string, number>();
let loaded: string | null = null,
  unsaved = false,
  newsTimer: ReturnType<typeof setTimeout> | undefined,
  typedAt = 0,
  typedTo = '';

function saved(room: string): ChatMessage[] | null {
  try {
    const text = localStorage.getItem(KEY + room);
    return text ? (JSON.parse(text) as { messages: ChatMessage[] }).messages : [];
  } catch {
    return null;
  }
}
/** The stored list is what all tabs of this browser share. */
function change(edit: (messages: ChatMessage[]) => ChatMessage[]): void {
  if (!loaded) return;
  const before = (unsaved ? null : saved(loaded)) ?? useChatStore.getState().messages,
    messages = edit(before).slice(-KEPT);
  useChatStore.setState({ messages });
  try {
    localStorage.setItem(KEY + loaded, JSON.stringify({ at: Date.now(), messages }));
    unsaved = false;
  } catch (error) {
    if (!unsaved) log.warn('The chat is only kept until this window closes', error);
    unsaved = true;
  }
}
function forgetOldRooms(): void {
  try {
    for (const key of Object.keys(localStorage))
      if (
        key.startsWith(KEY) &&
        Date.now() - ((JSON.parse(localStorage.getItem(key)!) as { at?: number }).at ?? 0) > KEPT_MS
      )
        localStorage.removeItem(key);
  } catch {
    /* no storage, nothing to forget */
  }
}
function announce(message: ChatMessage): void {
  const { thread } = useChatStore.getState(),
    from = threadOf(message);
  if (message.own) return;
  if (thread === from && document.visibilityState === 'visible') {
    readThread(from);
    return;
  }
  useChatStore.setState({ news: message });
  clearTimeout(newsTimer);
  newsTimer = setTimeout(() => useChatStore.setState({ news: null }), NEWS_MS);
}

/** Devices that can chat. Older editors do not say so and would not understand a message. */
function devices(): { device: string; memberId: string }[] {
  const { room, deviceId } = useCollabStore.getState(),
    able = new Set(
      usePresenceStore
        .getState()
        .people.flatMap(person => (person.state.chat && person.id.includes('/') ? [person.id.split('/')[0]!] : [])),
    );
  return (room?.peers ?? [])
    .filter(peer => peer.deviceId !== deviceId && able.has(peer.deviceId))
    .map(peer => ({ device: peer.deviceId, memberId: peer.memberId }));
}
function post(device: string, chat: Wire): void {
  project()?.signal?.(device, { chat } as unknown as JsonValue);
}
/** Sends own messages to every device of the audience that has not confirmed them, also when it comes back later. */
function deliver(): void {
  if (!project()?.signal || !useCollabStore.getState().room?.online || !hasCollabFeature('chat')) return;
  const own = useChatStore.getState().messages.filter(message => message.own),
    now = Date.now();
  for (const { device, memberId } of own.length ? devices() : []) {
    const batch: Sent[] = [];
    let chars = 0;
    for (const { id, at, text, to, audience, has } of own) {
      if (!audience.includes(memberId) || has?.includes(device) || now - (tried.get(`${device}/${id}`) ?? 0) < AGAIN_MS)
        continue;
      if (batch.length && (chars += text.length + 200) > BATCH_CHARS) break;
      batch.push({ id, at, text, to, audience });
      tried.set(`${device}/${id}`, now);
    }
    if (batch.length) post(device, { messages: batch });
  }
}

/** Writes to a member or to everyone. Another tab of this browser may speak for this device. */
export async function sendChat(to: string, text: string): Promise<void> {
  const active = project(),
    { member, room } = useCollabStore.getState(),
    words = text.trim().slice(0, CHAT_CHARS);
  if (!active || !member || !words) return;
  if (active.session.follower) {
    await active.session.follower.call('collab', ['chat', { to, text: words }]);
    return;
  }
  const audience = to === EVERYONE ? (room?.members ?? []).map(person => person.memberId) : [to, member.memberId];
  typedTo = '';
  change(messages => [
    ...messages,
    {
      id: crypto.randomUUID(),
      at: Date.now(),
      text: words,
      from: member.memberId,
      name: member.name,
      to,
      audience,
      own: true,
      has: [],
    },
  ]);
  deliver();
}
export function noteTyping(to: string): void {
  const now = Date.now(),
    { member } = useCollabStore.getState();
  if (to === typedTo && now - typedAt < TYPING_EVERY_MS) return;
  typedTo = to;
  typedAt = now;
  for (const { device, memberId } of devices())
    if (memberId !== member?.memberId && (to === EVERYONE || to === memberId)) post(device, { typing: to });
}
export function readThread(thread: string): void {
  if (useChatStore.getState().messages.some(message => !message.own && !message.read && threadOf(message) === thread))
    change(messages =>
      messages.map(message => (!message.read && threadOf(message) === thread ? { ...message, read: true } : message)),
    );
  if (useChatStore.getState().news && threadOf(useChatStore.getState().news!) === thread)
    useChatStore.setState({ news: null });
}
export function openThread(thread: string | null): void {
  useChatStore.setState(state => {
    if (thread && thread !== state.thread) countChatOpened(chatTab(thread));
    return { thread };
  });
  if (thread) readThread(thread);
}

/** The kind of chat tab, without saying who is in it. */
export const chatTab = (thread: string): ChatTab => (thread === EVERYONE ? 'everyone' : thread === DEV ? 'dev' : 'person');
export const isChatSignal = (data: JsonValue): data is { chat: JsonValue } =>
  !!data && typeof data === 'object' && 'chat' in data;
const isSent = (value: Sent): boolean =>
  !!value &&
  typeof value.id === 'string' &&
  typeof value.text === 'string' &&
  value.text.length <= CHAT_CHARS &&
  typeof value.to === 'string' &&
  Number.isFinite(value.at) &&
  Array.isArray(value.audience);
/** The room says which member a device belongs to, so nobody can write as someone else. */
export function hearChat(device: string, { chat }: { chat: JsonValue }): void {
  const { room, member } = useCollabStore.getState(),
    wire = chat as unknown as Wire,
    from = room?.peers.find(peer => peer.deviceId === device)?.memberId,
    person = room?.members.find(candidate => candidate.memberId === from);
  if (!hasCollabFeature('chat') || !member || !person || !wire || typeof wire !== 'object') return;
  const own = person.memberId === member.memberId;
  if ('typing' in wire) {
    if (own) return;
    const thread = wire.typing === EVERYONE ? EVERYONE : person.memberId,
      writer = { name: person.name };
    useChatStore.setState(state => ({ typing: { ...state.typing, [thread]: writer } }));
    setTimeout(
      () =>
        useChatStore.setState(state =>
          state.typing[thread] === writer
            ? { typing: Object.fromEntries(Object.entries(state.typing).filter(([key]) => key !== thread)) }
            : state,
        ),
      TYPING_MS,
    );
  } else if ('has' in wire && Array.isArray(wire.has)) {
    const ids = new Set(wire.has);
    change(messages =>
      messages.map(message =>
        message.own && ids.has(message.id) && !message.has?.includes(device)
          ? { ...message, has: [...(message.has ?? []), device] }
          : message,
      ),
    );
  } else if ('messages' in wire && Array.isArray(wire.messages)) {
    const heard = wire.messages
        .filter(isSent)
        .filter(message => own || message.to === EVERYONE || message.to === member.memberId),
      known = new Set(useChatStore.getState().messages.map(message => message.id));
    const next = heard
      .filter(message => !known.has(message.id))
      .map(({ id, at, text, to, audience }): ChatMessage => ({
        id,
        at: Math.min(at, Date.now()),
        text,
        to,
        audience,
        from: person.memberId,
        name: person.name,
        ...(own ? { own, has: [device] } : {}),
      }));
    if (next.length) {
      change(messages => [...messages, ...next]);
      useChatStore.setState(state => ({
        typing: Object.fromEntries(Object.entries(state.typing).filter(([, writer]) => writer.name !== person.name)),
      }));
      announce(next.at(-1)!);
    }
    post(device, { has: heard.map(message => message.id) });
  }
}

/** Runs while a project is edited together. */
export function startChat(): () => void {
  if (isStagePage()) return () => {};
  forgetOldRooms();
  const open = (room: string | null): void => {
    if (room === loaded) return;
    loaded = room;
    unsaved = false;
    tried.clear();
    useChatStore.setState({ ...CHAT_IDLE, messages: room ? (saved(room) ?? []) : [] });
  };
  open(useCollabStore.getState().roomId);
  const stored = (event: StorageEvent): void => {
    if (!loaded || event.key !== KEY + loaded) return;
    const known = new Set(useChatStore.getState().messages.map(message => message.id)),
      messages = saved(loaded) ?? [],
      next = messages.filter(message => !known.has(message.id)).at(-1);
    useChatStore.setState(state => ({
      messages,
      news: state.news && messages.some(message => message.id === state.news!.id && message.read) ? null : state.news,
    }));
    if (next) announce(next);
  };
  const seen = (): void => {
    const { thread } = useChatStore.getState();
    if (thread && document.visibilityState === 'visible') readThread(thread);
  };
  window.addEventListener('storage', stored);
  document.addEventListener('visibilitychange', seen);
  const ends = [
      useCollabStore.subscribe(state => state.roomId, open),
      usePresenceStore.subscribe(state => state.people.length, deliver),
    ],
    timer = setInterval(deliver, LOOK_MS);
  return () => {
    clearInterval(timer);
    clearTimeout(newsTimer);
    for (const end of ends) end();
    window.removeEventListener('storage', stored);
    document.removeEventListener('visibilitychange', seen);
    open(null);
  };
}
