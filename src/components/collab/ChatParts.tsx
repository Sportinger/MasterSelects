import type { CSSProperties, RefObject } from 'react';
import { DEV, EVERYONE } from '../../stores/chatStore';
import { t } from '../../i18n';

export interface ChatPartner {
  memberId: string;
  name: string;
  color: string;
}
export const tint = (color: string | undefined): CSSProperties =>
  ({ '--person': color ?? 'var(--text-secondary)' }) as CSSProperties;
/** Nobody in the project has this color. */
export const DEV_COLOR = '#f0a63a';

/** Who the next message goes to. The developer is not in the project and stands apart. */
export function ChatRecipients({
  thread,
  partners,
  waiting,
  onSelect,
}: {
  thread: string;
  partners: readonly ChatPartner[];
  /** Threads with something new. */ waiting: ReadonlySet<string>;
  onSelect: (thread: string) => void;
}) {
  const tab = ({ memberId, name, color }: ChatPartner) => (
    <button
      key={memberId}
      type="button"
      aria-pressed={memberId === thread}
      data-unread={waiting.has(memberId) || undefined}
      style={tint(color)}
      title={memberId === DEV ? t('Chat with the developer of MasterSelects') : undefined}
      onClick={() => onSelect(memberId)}
    >
      {name}
    </button>
  );
  return (
    <div className="chat-tabs" role="group" aria-label={t('Write to')}>
      <div className="chat-to">
        {[{ memberId: EVERYONE, name: t('Everyone'), color: 'var(--accent)' }, ...partners].map(tab)}
      </div>
      <div className="chat-to chat-to-dev">{tab({ memberId: DEV, name: t('Dev'), color: DEV_COLOR })}</div>
    </div>
  );
}

/** Enter sends, Shift and Enter starts a new line. */
export function ChatField({
  field,
  text,
  label,
  maxLength,
  busy = false,
  onWrite,
  onSend,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  text: string;
  label: string;
  maxLength: number;
  busy?: boolean;
  onWrite: (text: string) => void;
  onSend: () => void;
}) {
  return (
    <div className="chat-write">
      <textarea
        ref={field}
        rows={1}
        value={text}
        maxLength={maxLength}
        readOnly={busy}
        enterKeyHint="send"
        placeholder={label}
        aria-label={label}
        onChange={event => onWrite(event.target.value)}
        onKeyDown={event => {
          event.stopPropagation();
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            onSend();
          }
        }}
      />
      <button
        type="button"
        className="chat-send"
        aria-label={t('Send')}
        disabled={busy || !text.trim()}
        onPointerDown={event => event.preventDefault()}
        onClick={onSend}
      >
        ↑
      </button>
    </div>
  );
}
