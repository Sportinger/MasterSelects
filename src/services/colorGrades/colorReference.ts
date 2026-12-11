import { create } from 'zustand';
import { useTimelineStore } from '../../stores/timeline';
import type { TimelineClip } from '../../types/timeline';
import { captureStableRenderHostFrame } from '../aiTools/previewCapture';
import { ensureRenderForDiagnostics } from '../aiTools/handlers/renderOnce';
import { Logger } from '../logger';
import { t } from '../../i18n';

const log = Logger.create('ColorReference');

/**
 * A still of the rendered program (with its grade) kept beside the live preview, so a clip can be
 * matched to another one: shown with a draggable wipe or side by side. Runtime only: the image is an
 * object URL that is revoked when replaced or cleared, and nothing is saved in the project.
 */
export interface ColorReference {
  url: string;
  label: string;
  time: number;
  width: number;
  height: number;
}

export type ColorReferenceMode = 'wipe' | 'side';

interface ColorReferenceState {
  reference: ColorReference | null;
  capturing: boolean;
  error: string | null;
  mode: ColorReferenceMode;
  /** Wipe position, 0..1 from the left edge of the preview. */
  split: number;
  /** Reference on the right instead of the left. */
  swapped: boolean;
  hidden: boolean;
  setMode: (mode: ColorReferenceMode) => void;
  setSplit: (split: number) => void;
  toggleSwapped: () => void;
  toggleHidden: () => void;
  clear: () => void;
}

export const useColorReferenceStore = create<ColorReferenceState>()(set => ({
  reference: null,
  capturing: false,
  error: null,
  mode: 'wipe',
  split: 0.5,
  swapped: false,
  hidden: false,
  setMode: mode => set({ mode, hidden: false }),
  setSplit: split => set({ split: Math.min(1, Math.max(0, split)) }),
  toggleSwapped: () => set(state => ({ swapped: !state.swapped })),
  toggleHidden: () => set(state => ({ hidden: !state.hidden })),
  clear: () => set(state => {
    if (state.reference) URL.revokeObjectURL(state.reference.url);
    return { reference: null, error: null, hidden: false };
  }),
}));

const MAX_REFERENCE_WIDTH = 1920;

async function toReferenceImage(dataUrl: string): Promise<{ url: string; width: number; height: number }> {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const scale = Math.min(1, MAX_REFERENCE_WIDTH / image.naturalWidth);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.95));
  if (!blob) throw new Error(t('The reference frame could not be encoded'));
  return { url: URL.createObjectURL(blob), width: canvas.width, height: canvas.height };
}

function formatTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

/** The time a clip's reference is taken at: the playhead when it is inside the clip, else its middle. */
export function colorReferenceTimeForClip(clip: Pick<TimelineClip, 'startTime' | 'duration'>, playhead: number): number {
  const end = clip.startTime + clip.duration;
  return playhead >= clip.startTime && playhead < end ? playhead : clip.startTime + clip.duration / 2;
}

/**
 * Captures the rendered program at `time` (the playhead when omitted) as the reference and puts the
 * playhead back. The still includes every grade and effect, as the viewer sees it.
 */
export async function captureColorReference(options: { time?: number; label?: string } = {}): Promise<boolean> {
  const store = useColorReferenceStore;
  if (store.getState().capturing) return false;
  store.setState({ capturing: true, error: null });
  const timeline = useTimelineStore.getState();
  const previousPlayhead = timeline.playheadPosition;
  const time = options.time ?? previousPlayhead;
  try {
    if (time !== previousPlayhead) timeline.setPlayheadPosition(time);
    await ensureRenderForDiagnostics();
    const { capture } = await captureStableRenderHostFrame('auto', { settleMs: 500, maximumWaitMs: 2_000 });
    if (!capture.success) throw new Error(capture.error || t('No frame was rendered'));
    const image = await toReferenceImage(capture.dataUrl);
    store.setState(state => {
      if (state.reference) URL.revokeObjectURL(state.reference.url);
      return {
        reference: { ...image, time, label: `${options.label ? `${options.label} · ` : ''}${formatTime(time)}` },
        capturing: false,
        hidden: false,
      };
    });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.warn('Color reference capture failed', { message, time });
    store.setState({ capturing: false, error: t('Reference not captured: {message}', { message }) });
    return false;
  } finally {
    if (time !== previousPlayhead) useTimelineStore.getState().setPlayheadPosition(previousPlayhead);
  }
}
