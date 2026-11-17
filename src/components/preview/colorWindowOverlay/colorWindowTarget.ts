import { create } from 'zustand';

/** The clip whose Color tab is open; its selected correction node's window shows in the preview. */
const VISIBLE_KEY = 'masterselects.colorWindowOverlayVisible';
const readVisible = () => { try { return localStorage.getItem(VISIBLE_KEY) !== 'false'; } catch { return true; } };

export const useColorWindowTarget = create<{
  clipId: string | null;
  /** Whether the window outline shows in the preview at all (per browser, default on). */
  visible: boolean;
  setVisible(visible: boolean): void;
  setClipId(clipId: string | null): void;
  /** Clears the target only if it is still this clip (another Color tab may have taken over). */
  release(clipId: string): void;
}>(set => ({
  clipId: null,
  visible: readVisible(),
  setVisible: visible => { try { localStorage.setItem(VISIBLE_KEY, String(visible)); } catch { /* storage unavailable */ } set({ visible }); },
  setClipId: clipId => set({ clipId }),
  release: clipId => set(state => state.clipId === clipId ? { clipId: null } : state),
}));
