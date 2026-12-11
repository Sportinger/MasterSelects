import {
  useEffect,
  useId,
  useRef,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import type { StoredDevChatConversation } from '../../services/devChatService';
import { useDevChatConversation, type DevChatConversationOptions } from './useDevChatConversation';
import { useDraggableDialog } from './settings/useDraggableDialog';
import './DevChatDialog.css';
import { t, getLanguage } from '../../i18n';

interface DevChatDialogProps extends Omit<DevChatConversationOptions, 'kept'> {
  onClose: () => void;
}

function formatMessageTime(createdAt: string): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat(getLanguage(), {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatConversationLabel(conversation: StoredDevChatConversation): string {
  const createdAt = new Date(conversation.createdAt);
  const dateLabel = Number.isNaN(createdAt.getTime())
    ? t('Saved chat')
    : new Intl.DateTimeFormat(getLanguage(), {
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      month: 'short',
    }).format(createdAt);
  return conversation.preview
    ? t('{date} — {preview}', { date: dateLabel, preview: conversation.preview })
    : dateLabel;
}

export function DevChatDialog({
  onClose,
  onMessagesSeen,
  fetchMessages,
  sendMessage,
}: DevChatDialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const {
    conversationId,
    storedConversations,
    messages,
    draft,
    isLoading,
    isSending,
    sendError,
    error: visibleError,
    write,
    send,
    startConversation,
    selectConversation,
  } = useDevChatConversation({ onMessagesSeen, fetchMessages, sendMessage });
  const { position, isDragging, handleMouseDown } = useDraggableDialog(dialogRef);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    textareaRef.current?.focus();

    return () => {
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, []);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isSending) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };

    window.addEventListener('keydown', handleEscape, true);
    return () => window.removeEventListener('keydown', handleEscape, true);
  }, [isSending, onClose]);

  useEffect(() => {
    const messageList = messagesRef.current;
    if (messageList) messageList.scrollTop = messageList.scrollHeight;
  }, [messages]);

  const handleDialogKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab') return;

    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
    );
    if (!focusable?.length) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const focusField = () => window.requestAnimationFrame(() => textareaRef.current?.focus());
  const handleNewConversation = () => {
    startConversation();
    focusField();
  };
  const handleSelectConversation = (nextConversationId: string) => {
    selectConversation(nextConversationId);
    focusField();
  };
  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    await send();
    focusField();
  };

  return (
    <div className="dev-chat-backdrop" role="presentation">
      <div
        ref={dialogRef}
        className={`dev-chat-dialog${isDragging ? ' is-dragging' : ''}`}
        style={{
          left: position.x,
          top: position.y,
        }}
        role="dialog"
        aria-labelledby={titleId}
        onKeyDown={handleDialogKeyDown}
      >
        <div className="dev-chat-accent" aria-hidden="true" />
        <div className="dev-chat-header" onMouseDown={handleMouseDown}>
          <div>
            <h2 id={titleId}>{t('Chat with dev')}</h2>
            <p><span aria-hidden="true" /> {t('Replies appear here automatically')}</p>
          </div>
          <div className="dev-chat-header-actions">
            {storedConversations.length > 0 && (
              <label className="dev-chat-history">
                <span className="sr-only">{t('Saved chats')}</span>
                <select
                  aria-label={t('Saved chats')}
                  value={conversationId ?? ''}
                  disabled={isSending}
                  title={t('Open an earlier conversation')}
                  onChange={(event) => handleSelectConversation(event.target.value)}
                  onMouseDown={(event) => event.stopPropagation()}
                >
                  <option value="">{t('New chat')}</option>
                  {storedConversations.map((storedConversation) => (
                    <option
                      key={storedConversation.id}
                      value={storedConversation.id}
                    >
                      {formatConversationLabel(storedConversation)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {conversationId && (
              <button
                type="button"
                className="dev-chat-new"
                disabled={isSending}
                title={t('Forget this conversation on this device and start a new one')}
                onClick={handleNewConversation}
                onMouseDown={(event) => event.stopPropagation()}
              >
                {t('New conversation')}
              </button>
            )}
            <button
              type="button"
              className="dev-chat-close"
              aria-label={t('Close developer chat')}
              disabled={isSending}
              onClick={onClose}
              onMouseDown={(event) => event.stopPropagation()}
            >
              ×
            </button>
          </div>
        </div>

        <div
          ref={messagesRef}
          className="dev-chat-messages"
          role="log"
          aria-busy={isLoading}
          aria-live="polite"
          aria-relevant="additions"
        >
          {isLoading && messages.length === 0 ? (
            <div className="dev-chat-placeholder" role="status">
              <span className="dev-chat-spinner" aria-hidden="true" />
              {t('Loading conversation…')}
            </div>
          ) : messages.length === 0 ? (
            <div className="dev-chat-empty">
              <strong>{t('Start a conversation')}</strong>
              <span>{t('Send a message and the developer can reply here.')}</span>
            </div>
          ) : (
            messages.map((chatMessage) => {
              const displayTime = formatMessageTime(chatMessage.createdAt);
              const isDeliveryPending = (
                chatMessage.sender === 'user'
                && chatMessage.deliveryStatus === 'pending'
              );
              return (
                <div
                  key={chatMessage.id}
                  className={`dev-chat-message ${chatMessage.sender}${isDeliveryPending ? ' pending' : ''}`}
                >
                  <div className="dev-chat-message-meta">
                    <strong>{chatMessage.sender === 'developer' ? t('Dev') : t('You')}</strong>
                    {displayTime && (
                      <time dateTime={chatMessage.createdAt}>{displayTime}</time>
                    )}
                  </div>
                  <p>{chatMessage.message}</p>
                  {isDeliveryPending && (
                    <span className="dev-chat-delivery-status" role="status">
                      {t('Delivery pending…')}
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>

        <form onSubmit={handleSubmit}>
          {visibleError && (
            <div id={`${titleId}-error`} className="dev-chat-error" role="alert">
              {visibleError}
            </div>
          )}

          <label className="dev-chat-field">
            <span className="sr-only">{t('Message to the developer')}</span>
            <textarea
              ref={textareaRef}
              value={draft}
              maxLength={2000}
              rows={3}
              placeholder={t('Write a message…')}
              disabled={isSending}
              aria-invalid={sendError ? 'true' : undefined}
              aria-describedby={visibleError ? `${titleId}-error` : undefined}
              onChange={(event) => write(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter'
                  && !event.shiftKey
                  && !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
            />
          </label>

          <div className="dev-chat-actions">
            <span>{draft.length}/2000</span>
            <button
              type="submit"
              className="dev-chat-send"
              disabled={isSending || !draft.trim()}
            >
              {isSending ? (
                <>
                  <span className="dev-chat-spinner" aria-hidden="true" />
                  {t('Sending…')}
                </>
              ) : t('Send')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
