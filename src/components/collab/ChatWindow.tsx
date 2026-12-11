import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { CHAT_CHARS, chatTab, noteTyping, readThread, sendChat } from '../../services/collab/chat';
import { countMessageSent } from '../../services/collab/collabAnalytics';
import { EVERYONE, threadOf, useChatStore } from '../../stores/chatStore';
import { useCollabStore } from '../../stores/collabStore';
import { ChatField, tint, type ChatPartner } from './ChatParts';
import { t, getLanguage } from '../../i18n';

/** Unfinished text stays when the window closes or the recipient changes. */
const drafts = new Map<string, string>();
const clock = (at: number): string => new Date(at).toLocaleTimeString(getLanguage(), { hour: '2-digit', minute: '2-digit' });

/** A small chat below the circles. Opens ready to type; Enter sends, Escape closes. */
export function ChatWindow({
  thread,
  name,
  partners,
  recipients,
  actions,
}: {
  thread: string;
  /** Of the person at the other end. */ name: string;
  /** Everyone who can be written to. */ partners: ChatPartner[];
  recipients: ReactNode;
  /** For the person this chat is with. */ actions?: ReactNode;
}) {
  const all = useChatStore(state => state.messages),
    writer = useChatStore(state => state.typing[thread]),
    room = useCollabStore(state => state.room);
  const messages = all.filter(message => threadOf(message) === thread);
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
    countMessageSent(chatTab(thread));
    void sendChat(thread, words).catch(() => {
      setFailed(true);
      setText(current => current || words);
      drafts.set(thread, words);
    });
  };
  const devices = (memberId: string): string[] =>
    room?.peers.filter(peer => peer.memberId === memberId).map(peer => peer.deviceId) ?? [];
  const last = messages.at(-1);
  // Only said where it matters: the person is away and the message still waits here.
  const pending = thread !== EVERYONE && last?.own && !last.has?.length && !devices(thread).length;
  return (
    <div
      className="chat-window"
      role="dialog"
      aria-label={thread === EVERYONE ? t('Chat with everyone') : t('Chat with {name}', { name })}
    >
      {recipients}
      <div className="chat-list" ref={list} role="log" aria-live="polite">
        {!messages.length && (
          <p>{thread === EVERYONE ? t('Say hello to everyone in the project.') : t('Only {name} and you can read this.', { name })}</p>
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
          <div className="chat-message chat-typing" aria-label={t('{name} is writing', { name: writer.name })}>
            <span>
              <i />
              <i />
              <i />
            </span>
          </div>
        )}
      </div>
      {pending && <small className="chat-note">{t('{name} gets this when you are both here.', { name })}</small>}
      {failed && (
        <small className="chat-note" role="alert">
          {t('Not sent. Try again.')}
        </small>
      )}
      <ChatField
        field={field}
        text={text}
        label={thread === EVERYONE ? t('Message everyone') : t('Message {name}', { name })}
        maxLength={CHAT_CHARS}
        onWrite={write}
        onSend={send}
      />
      {actions && <div className="chat-actions">{actions}</div>}
    </div>
  );
}
