import { create } from 'zustand';
import { t } from '../../../i18n';

/**
 * Pausing the originals that come to this device, from the cloud or from other devices. A pause is no abort: what is
 * here stays (originalDownload.ts goes on where a copy stopped), the next byte range waits until the person continues.
 * Kept per project in localStorage, so it outlives a reload. Previews for playback are not paused.
 */
interface DownloadPauseStore {
  paused: boolean;
  /** Files whose copy waits for the pause to end, by media id. */
  held: Record<string, string>;
}
export const useDownloadPause = create<DownloadPauseStore>(() => ({ paused: false, held: {} }));
let now: DownloadPauseStore = { paused: false, held: {} };
useDownloadPause.subscribe(next => {
  now = next;
});

/** What the Media panel and an export say about a paused copy. */
export const DOWNLOADS_PAUSED = {
  label: t('Paused'),
  detail: t('You see a preview. Loading the original is paused on this device; continue it in the transfers window.'),
  export: t('Loading originals is paused on this device: continue the downloads in the transfers window first.'),
};
const pauseKey = (roomId: string): string => `ms.collab.download-paused.${roomId}`;
let roomHere: string | null = null;
const waiters = new Set<() => void>();

function storedPause(roomId: string | null): boolean {
  try {
    return !!roomId && localStorage.getItem(pauseKey(roomId)) === '1';
  } catch {
    return false;
  }
}
/** The project whose downloads this device handles now; reads its pause back after a reload. */
export function setDownloadPauseRoom(roomId: string | null): void {
  if (roomId === roomHere) return;
  roomHere = roomId;
  useDownloadPause.setState({ paused: storedPause(roomId), held: {} });
  if (!now.paused) release();
}
export const downloadsPaused = (): boolean => now.paused;

export function pauseDownloads(paused: boolean): void {
  try {
    if (roomHere && paused) localStorage.setItem(pauseKey(roomHere), '1');
    else if (roomHere) localStorage.removeItem(pauseKey(roomHere));
  } catch {
    /* Paused for this window only. */
  }
  useDownloadPause.setState({ paused });
  if (!paused) release();
}
function release(): void {
  for (const go of [...waiters]) go();
  waiters.clear();
}

/** Resolves at once, or when the person continues the downloads. `name` shows in the transfers window meanwhile. */
export async function waitWhileDownloadsPaused(id: string, name: string, onHold?: () => void): Promise<void> {
  if (!now.paused) return;
  if (!(id in now.held)) {
    useDownloadPause.setState({ held: { ...now.held, [id]: name } });
    onHold?.();
  }
  while (now.paused) await new Promise<void>(resolve => waiters.add(resolve));
  if (id in now.held) {
    const { [id]: _done, ...held } = now.held;
    useDownloadPause.setState({ held });
  }
}
