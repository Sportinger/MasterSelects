import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import type { DevChatNotificationState } from '../common/toolbar/useDevChatNotification';
import { useDevChatConversation, type UnsentDevMessage } from '../common/useDevChatConversation';
import { countMessageSent } from '../../services/collab/collabAnalytics';
import { ChatField, DEV_COLOR, tint } from './ChatParts';
import { t } from '../../i18n';

/** Unfinished text stays when the window closes or the recipient changes. */
const kept: UnsentDevMessage = { draft: '', pending: null };
const clock = (at: string): string =>
  new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** The same conversation as Info, Help, Chat with dev. Nothing from here reaches the people in the project. */
export function DevThread({
  recipients,
  onMessagesSeen,
}: {
  recipients: ReactNode;
  onMessagesSeen: DevChatNotificationState['markMessagesSeen'];
}) {
  const { messages, draft, isLoading, isSending, error, write, send } = useDevChatConversation({
    kept,
    onMessagesSeen,
  });
  const field = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => field.current?.focus({ preventScroll: true }), []);
  useLayoutEffect(() => {
    const box = list.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages.length]);
  return (
    <div className="chat-window" role="dialog" aria-label={t('Chat with the developer')}>
      {recipients}
      <small className="chat-note chat-dev-note">
        {t('Goes to the developer of MasterSelects, not to the people in this project. Not end-to-end encrypted.')}
      </small>
      <div className="chat-list" ref={list} role="log" aria-live="polite" aria-busy={isLoading}>
        {!messages.length && <p>{isLoading ? t('Loading…') : t('Ask a question or report a problem.')}</p>}
        {messages.map(message => (
          <div
            key={message.id}
            className="chat-message"
            data-own={message.sender === 'user' || undefined}
            style={tint(DEV_COLOR)}
            title={clock(message.createdAt)}
          >
            <span>{message.message}</span>
            {message.sender === 'user' && message.deliveryStatus === 'pending' && <small>{t('Delivery pending…')}</small>}
          </div>
        ))}
      </div>
      {error && (
        <small className="chat-note" role="alert">
          {error}
        </small>
      )}
      <ChatField
        field={field}
        text={draft}
        label={t('Message the developer')}
        maxLength={2000}
        busy={isSending}
        onWrite={write}
        onSend={() => {
          if (draft.trim()) countMessageSent('dev');
          void send();
        }}
      />
    </div>
  );
}
