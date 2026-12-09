import { productAnalytics } from '../productAnalytics';

/**
 * Counts how sharing is used, for the product analytics (docs/Features/Product-Analytics.md#collaboration).
 * Only the fixed choices below leave the device: never a room, key, name, file or message text.
 * The service drops everything while the person has turned analytics off or sends Do Not Track or GPC.
 */
export type CollabLine = 'direct' | 'relay' | 'lan' | 'alone';
export type ChatTab = 'everyone' | 'person' | 'dev';

const MESSAGE_WINDOW_MS = 60_000;
const MAX_MESSAGES = 500;
const MB = 1024 * 1024;

export function countProjectShared(room: 'cloud' | 'lan'): void {
  productAnalytics.track('collab_project_shared', { room });
}

export function countJoined(as: 'guest' | 'account', line: CollabLine): void {
  productAnalytics.track('collab_joined', { as, line });
}

export function countChatOpened(tab: ChatTab): void {
  productAnalytics.track('collab_chat_opened', { tab });
}

const waiting = new Map<ChatTab, number>();
let timer: ReturnType<typeof setTimeout> | null = null;

function sendMessageCounts(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  for (const [tab, count] of waiting) productAnalytics.track('collab_messages_sent', { tab, count: Math.min(count, MAX_MESSAGES) });
  waiting.clear();
}

/** One event per tab and minute at most, so a lively chat does not use up the server's rate limit. */
export function countMessageSent(tab: ChatTab): void {
  waiting.set(tab, (waiting.get(tab) ?? 0) + 1);
  timer ??= setTimeout(sendMessageCounts, MESSAGE_WINDOW_MS);
}

if (typeof window !== 'undefined') {
  // Before the page goes away the open minute is counted too; the service sends it with keepalive.
  const leave = (): void => {
    if (!waiting.size) return;
    sendMessageCounts();
    void productAnalytics.flush({ keepalive: true });
  };
  window.addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') leave();
  });
}

export function sizeClass(bytes: number): 'under_10mb' | '10_100mb' | '100mb_1gb' | 'over_1gb' {
  if (bytes < 10 * MB) return 'under_10mb';
  if (bytes < 100 * MB) return '10_100mb';
  if (bytes < 1024 * MB) return '100mb_1gb';
  return 'over_1gb';
}

/** `line` is left out where this tab cannot see it (another tab of this browser fetched it). */
export function countOriginalFetched(
  bytes: number,
  outcome: 'done' | 'failed' | 'cancelled',
  line?: 'direct' | 'relay',
): void {
  productAnalytics.track('collab_original_fetched', { size: sizeClass(bytes), outcome, ...(line ? { line } : {}) });
}

/** For tests: sends the open minute at once. */
export function flushCollabCountsForTest(): void {
  sendMessageCounts();
}
