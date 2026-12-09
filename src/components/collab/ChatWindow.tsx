import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { CHAT_CHARS, noteTyping, openThread, readThread, sendChat } from '../../services/collab/chat';
import { EVERYONE, threadOf, useChatStore } from '../../stores/chatStore';
import { useCollabStore } from '../../stores/collabStore';

export interface ChatPartner {
  memberId: string;
  name: string;
  color: string;
}
/** Unfinished text stays when the window closes or the recipient changes. */
const drafts = new Map<string, string>();
const clock = (at: number): string => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const tint = (color: string | undefined): CSSProperties =>
  ({ '--person': color ?? 'var(--text-secondary)' }) as CSSProperties;

/** A small chat below the circles. Opens ready to type; Enter sends, Escape closes. */
export function ChatWindow({
  thread,
  partners,
  actions,
}: {
  thread: string;
  /** Everyone who can be written to. */ partners: ChatPartner[];
  /** For the person this chat is with. */ actions?: ReactNode;
}) {
  const all = useChatStore(state => state.messages),
    writer = useChatStore(state => state.typing[thread]),
    room = useCollabStore(state => state.room);
  const messages = all.filter(message => threadOf(message) === thread),
    waiting = new Set(all.filter(message => !message.own && !message.read).map(threadOf));
  const [text, setText] = useState(() => drafts.get(thread) ?? ''),
    [failed, setFailed] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null),
    list = useRef<HTMLDivElement>(null);
  const [alreadyHere] = useState(() => new Set(messages.map(message => message.id)));
  useEffect(() => {
    field.current?.focus({ preventScroll: true });
    readThread(thread);
  }, [thread]);
  useLayoutEffect(() => {
    const box = list.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages.length, writer]);
  const write = (value: string): void => {
    setText(value);
    setFailed(false);
    drafts.set(thread, value);
    if (value.trim()) noteTyping(thread);
  };
  const send = (): void => {
    const words = text;
    if (!words.trim()) return;
    write('');
    field.current?.focus();
    void sendChat(thread, words).catch(() => {
      setFailed(true);
      setText(current => current || words);
      drafts.set(thread, words);
    });
  };
  const devices = (memberId: string): string[] =>
    room?.peers.filter(peer => peer.memberId === memberId).map(peer => peer.deviceId) ?? [];
  const last = messages.at(-1),
    name =
      partners.find(partner => partner.memberId === thread)?.name ??
      room?.members.find(member => member.memberId === thread)?.name ??
      messages.find(message => !message.own)?.name ??
      'Guest';
  // Only said where it matters: the person is away and the message still waits here.
  const pending = thread !== EVERYONE && last?.own && !last.has?.length && !devices(thread).length;
  return (
    <div
      className="chat-window"
      role="dialog"
      aria-label={thread === EVERYONE ? 'Chat with everyone' : `Chat with ${name}`}
    >
      <div className="chat-to" role="group" aria-label="Write to">
        {[
          { memberId: EVERYONE, name: 'Everyone', color: 'var(--accent)' },
          ...partners,
          ...(thread === EVERYONE || partners.some(partner => partner.memberId === thread)
            ? []
            : [{ memberId: thread, name, color: 'var(--text-secondary)' }]),
        ].map(partner => (
          <button
            key={partner.memberId}
            type="button"
            aria-pressed={partner.memberId === thread}
            data-unread={waiting.has(partner.memberId) || undefined}
            style={tint(partner.color)}
            onClick={() => openThread(partner.memberId)}
          >
            {partner.name}
          </button>
        ))}
      </div>
      <div className="chat-list" ref={list} role="log" aria-live="polite">
        {!messages.length && (
          <p>{thread === EVERYONE ? 'Say hello to everyone in the project.' : `Only ${name} and you can read this.`}</p>
        )}
        {messages.map((message, at) => {
          const first = messages[at - 1]?.from !== message.from;
          return (
            <div
              key={message.id}
              className="chat-message"
              data-own={message.own || undefined}
              data-new={!alreadyHere.has(message.id) || undefined}
              style={tint(partners.find(partner => partner.memberId === message.from)?.color)}
              title={clock(message.at)}
            >
              {first && !message.own && thread === EVERYONE && <small>{message.name}</small>}
              <span>{message.text}</span>
            </div>
          );
        })}
        {writer && (
          <div className="chat-message chat-typing" aria-label={`${writer.name} is writing`}>
            <span>
              <i />
              <i />
              <i />
            </span>
          </div>
        )}
      </div>
      {pending && <small className="chat-note">{name} gets this when you are both here.</small>}
      {failed && (
        <small className="chat-note" role="alert">
          Not sent. Try again.
        </small>
      )}
      <div className="chat-write">
        <textarea
          ref={field}
          rows={1}
          value={text}
          maxLength={CHAT_CHARS}
          enterKeyHint="send"
          placeholder={thread === EVERYONE ? 'Message everyone' : `Message ${name}`}
          aria-label={thread === EVERYONE ? 'Message everyone' : `Message ${name}`}
          onChange={event => write(event.target.value)}
          onKeyDown={event => {
            event.stopPropagation();
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              send();
            }
          }}
        />
        <button
          type="button"
          className="chat-send"
          aria-label="Send"
          disabled={!text.trim()}
          onPointerDown={event => event.preventDefault()}
          onClick={send}
        >
          ↑
        </button>
      </div>
      {actions && <div className="chat-actions">{actions}</div>}
    </div>
  );
}
