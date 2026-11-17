import { useMediaStore } from '../../../stores/mediaStore';
import { useShallow } from 'zustand/react/shallow';

interface ClipSourceRef { source?: { mediaFileId?: string } | null; mediaFileId?: string }

/** Pixel size of a clip's media file, for overlays of clips that have no rendered layer of their own. */
export function useClipSourceSize(clip: ClipSourceRef | undefined): { width?: number; height?: number } | null {
  const mediaFileId = clip?.source?.mediaFileId ?? clip?.mediaFileId;
  return useMediaStore(useShallow(state => {
    const file = mediaFileId ? state.files.find(candidate => candidate.id === mediaFileId) : undefined;
    return file ? { width: file.width, height: file.height } : null;
  }));
}
