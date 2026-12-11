import { useCollabStore } from '../../stores/collabStore';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { openThread } from '../../services/collab/chat';
import { DEV, EVERYONE, threadOf, useChatStore } from '../../stores/chatStore';
import { getPanelConfig } from '../../stores/dockStore/panelRegistry';
import { usePresenceStore, type PresencePerson } from '../../stores/presenceStore';
import type { DevChatNotificationState } from '../common/toolbar/useDevChatNotification';
import { ChatRecipients, type ChatPartner } from './ChatParts';
import { ChatWindow } from './ChatWindow';
import { DevThread } from './DevThread';
import { ShowControls } from './ShowControls';
import './Chat.css';
import { t } from '../../i18n';

const presence = () => import('../../services/collab/presence');
const initials = (name: string): string =>
  name
    .split(/\s+/u)
    .map(part => part[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
const tint = (color: string): CSSProperties => ({ '--person': color }) as CSSProperties;
/** For example "Nodes, Interview 3, Opacity". */
function describePlace({ state }: PresencePerson): string {
  return (
    [
      state.panel ? t(getPanelConfig(state.panel).title) : null,
      state.object?.name,
      state.field !== state.object?.name ? state.field : null,
    ]
      .filter(Boolean)
      .join(', ') || t('In the project')
  );
}

/** Everyone else in the project. A click on a circle opens the chat with that person; from there, or from the list, one click goes where they are. */
export function PresencePeople({
  phone = false,
  dev,
}: {
  /** Replies of the developer, shared with the Info menu. */ dev: DevChatNotificationState;
  /** Only circles and chat: the phone editor has no panels to go to. */ phone?: boolean;
}) {
  const { people, following, output, quiet, setQuiet } = usePresenceStore(),
    { features, room, member } = useCollabStore();
  const { messages, thread, news } = useChatStore();
  const show = !phone && features.includes('show'),
    chat = features.includes('chat') && !!member && !!room && room.members.length > 1;
  const [open, setOpen] = useState(false),
    root = useRef<HTMLDivElement>(null),
    shown = open || (chat && thread !== null);
  useEffect(() => {
    if (!shown) return;
    const close = () => {
      setOpen(false);
      openThread(null);
    };
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close();
      }
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', escape, true);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', escape, true);
    };
  }, [shown]);
  if (!people.length && !chat) return null;
  const go = (person: PresencePerson) => {
    setOpen(false);
    openThread(null);
    void presence().then(({ goTo }) => goTo(person.id));
  };
  const followOrStop = (person: PresencePerson) => {
    setOpen(false);
    openThread(null);
    void presence().then(({ follow, stopFollowing }) =>
      person.id === following ? stopFollowing() : follow(person.id),
    );
  };
  const write = (to: string) => {
    if (to === DEV) dev.openUnread();
    openThread(to);
  };
  const talk = (to: string) => {
    setOpen(false);
    if (thread === to) openThread(null);
    else write(to);
  };
  const followed = people.find(person => person.id === following);
  const canChat = (person: PresencePerson) =>
    chat && !person.agent && person.memberId !== member.memberId && !!person.state.chat;
  const partners: ChatPartner[] = [
    ...new Map(
      people.filter(canChat).map(({ memberId, name, color }) => [memberId, { memberId, name, color }]),
    ).values(),
  ];
  const unread = new Map<string, number>();
  for (const message of messages)
    if (!message.own && !message.read) unread.set(threadOf(message), (unread.get(threadOf(message)) ?? 0) + 1);
  const circles = (phone ? people.filter(canChat) : people).slice(0, 4),
    inCircles = new Set(circles.filter(canChat).map(person => person.memberId));
  // People who left or have no circle of their own ring the common bubble.
  const elsewhere = [...unread].filter(([from]) => !inCircles.has(from)),
    waiting = elsewhere.reduce((sum, [, count]) => sum + count, 0) + dev.unreadCount;
  const others = thread === null || thread === EVERYONE || thread === DEV ? null : thread;
  const name =
    partners.find(({ memberId }) => memberId === others)?.name ??
    room?.members.find(({ memberId }) => memberId === others)?.name ??
    messages.find(message => !message.own && threadOf(message) === others)?.name ??
    t('Guest');
  const away = others && !partners.some(({ memberId }) => memberId === others);
  const recipients = thread !== null && (
    <ChatRecipients
      thread={thread}
      partners={away ? [...partners, { memberId: others, name, color: 'var(--text-secondary)' }] : partners}
      waiting={new Set([...unread.keys(), ...(dev.unreadCount ? [DEV] : [])])}
      onSelect={write}
    />
  );
  const partner = people.find(person => person.memberId === thread && canChat(person));
  return (
    <div
      className="presence-people"
      ref={root}
      onPointerUp={event => {
        if (event.target instanceof HTMLElement) event.target.closest('button')?.blur();
      }}
    >
      {show && <ShowControls />}
      {followed && !phone && (
        <button
          type="button"
          className="presence-following"
          style={tint(followed.color)}
          onClick={() => {
            void presence().then(({ stopFollowing }) => stopFollowing());
          }}
        >
          {t('Following {name} · Stop', { name: followed.name })}
        </button>
      )}
      {circles.map((person, at) => {
        const talks = canChat(person),
          count =
            talks && circles.findIndex(other => other.memberId === person.memberId && canChat(other)) === at
              ? (unread.get(person.memberId) ?? 0)
              : 0,
          place = describePlace(person);
        return (
          <button
            key={person.id}
            type="button"
            className="presence-avatar"
            data-unread={count || undefined}
            aria-expanded={talks ? thread === person.memberId : undefined}
            style={tint(person.color)}
            title={talks
              ? t('{name}: {place}. Click to chat.', { name: person.name, place })
              : t('{name}: {place}. Click to go there.', { name: person.name, place })}
            aria-label={
              talks
                ? count
                  ? t('Chat with {name}, {count} new', { name: person.name, count })
                  : t('Chat with {name}', { name: person.name })
                : t('Go to {name}: {place}', { name: person.name, place })
            }
            onClick={() => (talks ? talk(person.memberId) : go(person))}
          >
            {initials(person.name)}
            {count > 0 && <b key={count}>{count > 9 ? '9+' : count}</b>}
          </button>
        );
      })}
      {chat && (
        <button
          type="button"
          className="presence-avatar chat-everyone"
          data-unread={waiting || undefined}
          aria-expanded={thread === EVERYONE || thread === DEV}
          aria-label={waiting ? t('Chat with everyone, {count} new', { count: waiting }) : t('Chat with everyone')}
          title={t('Chat with everyone')}
          onClick={() => {
            if (thread === DEV) openThread(null);
            else talk(thread !== null ? EVERYONE : (elsewhere[0]?.[0] ?? (dev.unreadCount ? DEV : EVERYONE)));
          }}
        >
          <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
            <path
              d="M3 2.5h10A1.5 1.5 0 0 1 14.5 4v6A1.5 1.5 0 0 1 13 11.5H7L3.5 14.5v-3H3A1.5 1.5 0 0 1 1.5 10V4A1.5 1.5 0 0 1 3 2.5Z"
              fill="currentColor"
            />
          </svg>
          {waiting > 0 && <b key={waiting}>{waiting > 9 ? '9+' : waiting}</b>}
        </button>
      )}
      {!phone && people.length > 0 && (
        <button
          type="button"
          className="presence-more"
          aria-expanded={open}
          aria-label={t('Where everyone is')}
          title={t('Where everyone is')}
          onClick={() => {
            openThread(null);
            setOpen(value => !value);
          }}
        >
          {people.length > 4 ? `+${people.length - 4}` : '▾'}
        </button>
      )}
      {open && !phone && (
        <div className="presence-list">
          {people.map(person => (
            <div key={person.id} className="presence-row" style={tint(person.color)}>
              <button type="button" className="presence-place" onClick={() => go(person)}>
                <strong>{person.name}</strong>
                <small>{describePlace(person)}</small>
              </button>
              {canChat(person) && (
                <button type="button" onClick={() => talk(person.memberId)}>
                  {t('Chat')}
                </button>
              )}
              {!person.agent && (
                <button type="button" onClick={() => followOrStop(person)}>
                  {person.id === following ? t('Stop') : t('Follow')}
                </button>
              )}
            </div>
          ))}
          {show && (
            <label className="presence-quiet">
              <input
                type="checkbox"
                checked={output}
                onChange={event => {
                  const on = event.target.checked;
                  setOpen(false);
                  void import('../../services/collab/showOutput').then(({ setShowOutput }) => setShowOutput(on));
                }}
              />{' '}
              {t('This computer shows the output')}
            </label>
          )}
          <label className="presence-quiet">
            <input type="checkbox" checked={quiet} onChange={event => setQuiet(event.target.checked)} /> {t('Hide marks and pointers')}
          </label>
        </div>
      )}
      {chat && thread === DEV && <DevThread recipients={recipients} onMessagesSeen={dev.markMessagesSeen} />}
      {chat && thread !== null && thread !== DEV && (
        <ChatWindow
          key={thread}
          thread={thread}
          name={name}
          recipients={recipients}
          partners={partners}
          actions={
            partner &&
            !phone && (
              <>
                <span>{describePlace(partner)}</span>
                <button type="button" onClick={() => go(partner)}>
                  {t('Go there')}
                </button>
                <button type="button" onClick={() => followOrStop(partner)}>
                  {partner.id === following ? t('Stop following') : t('Follow')}
                </button>
              </>
            )
          }
        />
      )}
      {chat && news && thread === null && !open && (
        <button
          key={news.id}
          type="button"
          className="chat-news"
          style={tint(people.find(person => person.memberId === news.from)?.color ?? 'var(--text-secondary)')}
          onClick={() => talk(threadOf(news))}
        >
          <strong>{news.to === EVERYONE ? t('{name} to everyone', { name: news.name }) : news.name}</strong>
          <span>{news.text}</span>
        </button>
      )}
    </div>
  );
}
