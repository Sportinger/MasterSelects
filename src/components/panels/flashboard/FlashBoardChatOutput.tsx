import { useEffect, useState, type RefObject } from 'react';
import { collapseNodeStreamBlocks } from './nodeStreamDisplay';
import type { FlashBoardChatMessage as StoredFlashBoardChatMessage } from '../../../stores/flashboardStore';
import type { AgentActivityEvent } from '../../../services/flashboard/FlashBoardChatTypes';
import type { StoryboardDecisionSelection } from '../../../services/storyboard/decisions';
import { KernelRunCard, KernelRunProgress } from './KernelRunCard';
import { StoryboardDecisionCard } from './storyboard';
import { canCopyFlashBoardChatMessage } from './FlashBoardChatMessageCopy';
import './KernelRunCard.css';
import { t } from '../../../i18n';
import { tr } from '../../../i18n/rich';

export type FlashBoardChatMessage = StoredFlashBoardChatMessage;

interface FlashBoardChatOutputProps {
  chatError: string | null;
  chatHistoryRef: RefObject<HTMLDivElement | null>;
  copiedChatMessageId: string | null;
  messages: FlashBoardChatMessage[];
  isChatting?: boolean;
  showChatCloudActions: boolean;
  onAuthClick: () => void;
  onMessageDoubleClick: (message: FlashBoardChatMessage) => void;
  onPricingClick: () => void;
  onDecisionSubmit?: (selection: StoryboardDecisionSelection) => void;
}

function activityText(event: AgentActivityEvent): string {
  if (event.kind === 'narration') return event.text;
  if (event.kind === 'progress') {
    return event.current !== undefined && event.total !== undefined
      ? `${event.label} (${event.current}/${event.total})`
      : event.label;
  }
  if (event.phase === 'completed') return t('{label} completed', { label: event.safeLabel });
  if (event.phase === 'failed') return t('{label} failed', { label: event.safeLabel });
  return event.safeLabel;
}

function activityMeta(event: AgentActivityEvent): string {
  if (event.kind === 'narration') return event.phase;
  if (event.kind === 'operation') return event.phase;
  return 'progress';
}

/** The phase word shown in the work log; activityMeta stays the id used in class names. */
function activityMetaLabel(meta: string): string {
  switch (meta) {
    case 'inspecting': return t('inspecting');
    case 'planning': return t('planning');
    case 'acting': return t('acting');
    case 'verifying': return t('verifying');
    case 'started': return t('started');
    case 'completed': return t('completed');
    case 'failed': return t('failed');
    case 'progress': return t('progress');
    default: return meta;
  }
}

interface CompactActivityEntry {
  count: number;
  event: AgentActivityEvent;
}

function compactActivityEntries(events: AgentActivityEvent[]): CompactActivityEntry[] {
  const resolved: AgentActivityEvent[] = [];
  const operationIndexes = new Map<string, number>();

  for (const event of events) {
    if (event.kind !== 'operation' || !event.operationId) {
      resolved.push(event);
      continue;
    }
    const existingIndex = operationIndexes.get(event.operationId);
    if (existingIndex === undefined) {
      operationIndexes.set(event.operationId, resolved.length);
      resolved.push(event);
    } else {
      resolved[existingIndex] = event;
    }
  }

  const compact: CompactActivityEntry[] = [];
  for (const event of resolved) {
    const previous = compact.at(-1);
    if (
      event.kind === 'operation'
      && previous?.event.kind === 'operation'
      && previous.event.phase === event.phase
      && previous.event.safeLabel === event.safeLabel
    ) {
      previous.count += 1;
    } else {
      compact.push({ count: 1, event });
    }
  }
  return compact;
}

function ActivityEntries({ events }: { events: AgentActivityEvent[] }) {
  return (
    <ol className="fb-chat-activity-entries">
      {compactActivityEntries(events).map(({ count, event }) => (
        <li className={`is-${event.kind} is-${activityMeta(event)}`} key={event.id}>
          <span className="fb-chat-activity-meta">{activityMetaLabel(activityMeta(event))}</span>
          <span>{activityText(event)}{count > 1 ? ` ×${count}` : ''}</span>
        </li>
      ))}
    </ol>
  );
}

function formatElapsed(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1_000));
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  return `${minutes}:${String(totalSeconds % 60).padStart(2, '0')}`;
}

function RunningIndicator({ detail, startedAt }: { detail?: string; startedAt?: number }) {
  const [fallbackStartedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(interval);
  }, []);
  const effectiveStartedAt = startedAt ?? fallbackStartedAt;
  const elapsed = formatElapsed(now - effectiveStartedAt);

  return (
    <div
      className="fb-chat-running-indicator"
      role="status"
      aria-label={detail ? t('AI working: {detail}, {elapsed}', { detail, elapsed }) : t('AI working, {elapsed}', { elapsed })}
      title={detail}
    >
      <span className="fb-chat-activity-spinner" aria-hidden="true" />
      <span className="fb-chat-running-detail">{detail ?? t('Working')}</span>
      <span className="fb-chat-running-elapsed">{elapsed}</span>
    </div>
  );
}

function ChatActivity({ message }: { message: FlashBoardChatMessage }) {
  const events = message.activityEvents ?? [];
  if (events.length === 0) return null;

  // The latest chronological event owns the live headline. This keeps
  // model-authored narration useful without letting it mask a later,
  // authoritative runtime completion or failure.
  const latest = events[events.length - 1]!;

  if (message.isPending) {
    return (
      <section className="fb-chat-activity is-active" aria-label={t('AI work log')}>
        <div className="fb-chat-activity-latest" aria-atomic="true" aria-live="polite">
          <span className="fb-chat-activity-spinner" aria-hidden="true" />
          <span>{activityText(latest)}</span>
        </div>
        <div className="fb-chat-activity-log">
          <div className="fb-chat-activity-title">{t('Work log')}</div>
          <ActivityEntries events={events} />
        </div>
      </section>
    );
  }

  return (
    <details className="fb-chat-activity is-settled">
      <summary>{tr('Work log {count}', { count: <span>{events.length}</span> })}</summary>
      <ActivityEntries events={events} />
    </details>
  );
}

export function FlashBoardChatOutput({
  chatError,
  chatHistoryRef,
  copiedChatMessageId,
  messages,
  isChatting = false,
  showChatCloudActions,
  onAuthClick,
  onMessageDoubleClick,
  onPricingClick,
  onDecisionSubmit,
}: FlashBoardChatOutputProps) {
  if (messages.length === 0 && !chatError) {
    return null;
  }

  const lastIndex = messages.length - 1;
  const pendingMessage = [...messages].reverse().find((message) => message.isPending);
  const latestActivity = pendingMessage?.activityEvents?.at(-1);
  const runningDetail = latestActivity
    ? activityText(latestActivity)
    : pendingMessage?.kernelProgress?.label;

  return (
    <div className="fb-chat-output" ref={chatHistoryRef} aria-label={t('Chat history')}>
      {messages.map((message, index) => {
        // A kernel turn carries structured evidence, so it renders as a run
        // card rather than a prose bubble.
        if (message.role === 'assistant' && message.kernelReport) {
          return (
            <div className="fb-chat-message assistant is-kernel" key={message.id}>
              <KernelRunCard isLatest={index === lastIndex} report={message.kernelReport} />
              <ChatActivity message={message} />
            </div>
          );
        }

        if (message.isPending && message.kernelProgress) {
          return (
            <div className="fb-chat-message assistant is-pending is-kernel" key={message.id}>
              <KernelRunProgress progress={message.kernelProgress} />
              <ChatActivity message={message} />
            </div>
          );
        }

        const canCopy = canCopyFlashBoardChatMessage(message);
        const copied = copiedChatMessageId === message.id;

        return (
          <div
            key={message.id}
            className={`fb-chat-message ${message.role} ${message.isPending ? 'is-pending' : ''} ${message.isStreaming ? 'is-streaming' : ''} ${message.isError ? 'is-error' : ''} ${canCopy ? 'is-copyable' : ''} ${copied ? 'is-copied' : ''}`}
            onDoubleClick={() => onMessageDoubleClick(message)}
            title={canCopy
              ? message.role === 'user' ? t('Double-click to copy prompt') : t('Double-click to copy response')
              : undefined}
          >
            <div className="fb-chat-output-label">
              {copied ? t('Copied') : message.role === 'user' ? t('You') : message.isError ? t('Error') : t('AI')}
            </div>
            {(!message.isPending || message.isStreaming || !message.activityEvents?.length) && (
              <div
                className="fb-chat-output-message"
                aria-live={message.isStreaming ? 'polite' : undefined}
              >
                {message.role === 'user'
                  ? message.text
                  // Status and error texts of the app are marked English data; the assistant's own words are not translated.
                  : message.isError || (message.isPending && !message.isStreaming) || message.text === 'Empty response.'
                    ? t(message.text)
                    : collapseNodeStreamBlocks(message.text)}
              </div>
            )}
            <ChatActivity message={message} />
            {message.decisionId && onDecisionSubmit && (
              <StoryboardDecisionCard
                decisionId={message.decisionId}
                isBusy={isChatting}
                onSubmit={onDecisionSubmit}
              />
            )}
          </div>
        );
      })}
      {chatError && (
        <div className={`fb-chat-message assistant is-error ${showChatCloudActions ? 'has-cloud-actions' : ''}`}>
          <div className="fb-chat-output-label">{t('Error')}</div>
          <div className="fb-chat-output-message">{t(chatError)}</div>
          {showChatCloudActions && (
            <div className="fb-chat-error-actions">
              <button type="button" onClick={onPricingClick}>
                {t('Prices')}
              </button>
              <button type="button" onClick={onAuthClick}>
                {t('Sign in')}
              </button>
            </div>
          )}
        </div>
      )}
      {isChatting && (
        <RunningIndicator
          detail={runningDetail}
          startedAt={pendingMessage?.createdAt ?? pendingMessage?.activityEvents?.[0]?.createdAt}
        />
      )}
    </div>
  );
}
