import { useMediaStore } from '../../stores/mediaStore';
import type { PictureSource } from './pictureLinks';

const LONG_SIDE = 1920;
function size(): { width: number; height: number } {
  const { compositions, activeCompositionId } = useMediaStore.getState(), { width, height } = compositions.find(comp => comp.id === activeCompositionId) ?? { width: 1920, height: 1080 };
  const scale = Math.min(1, LONG_SIDE / Math.max(width, height)), even = (value: number): number => Math.max(2, Math.round(value * scale / 2) * 2);
  return { width: even(width), height: even(height) };
}
/** What this editor shows, for people who watch from elsewhere. */
export const programPicture: Pick<PictureSource, 'open' | 'shape'> = {
  shape: () => { const { width, height } = size(); return `${width}x${height}`; },
  open: async () => (await import('../liveStream/programTap')).createProgramTap({ ...size(), fps: 30, includeMasterAudio: true }),
};
