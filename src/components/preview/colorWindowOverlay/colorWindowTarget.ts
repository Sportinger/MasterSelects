import { create } from 'zustand';

/** The clip whose Color tab is open; its selected correction node's window shows in the preview. */
export const useColorWindowTarget = create<{
  clipId: string | null;
  setClipId(clipId: string | null): void;
  /** Clears the target only if it is still this clip (another Color tab may have taken over). */
  release(clipId: string): void;
}>(set => ({
  clipId: null,
  setClipId: clipId => set({ clipId }),
  release: clipId => set(state => state.clipId === clipId ? { clipId: null } : state),
}));
