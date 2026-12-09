// What an import that takes too long shows while it runs, and the thumbnail it delivers late.
// Both only touch the media entry they were started for (same id, same source File): a stale import never
// writes into another project's or a replaced entry, and a late thumbnail never adds a second entry.

import type { MediaState } from '../../types';
import { fileImportLog as log } from './log';

type MediaSet = (partial: Partial<MediaState> | ((state: MediaState) => Partial<MediaState>)) => void;
type MediaGet = () => MediaState;

/** Shows on the importing placeholder which phases it waits on for too long (cleared with an empty list). */
export function showImportWaiting(set: MediaSet, id: string, file: File, phases: readonly string[]): void {
  set((state) => ({
    files: state.files.map((candidate) => {
      if (candidate.id !== id || candidate.file !== file || !candidate.isImporting) return candidate;
      if (!phases.length) {
        if (!candidate.importWaitingOn) return candidate;
        const { importWaitingOn: _cleared, ...rest } = candidate;
        return rest;
      }
      return { ...candidate, importWaitingOn: [...phases] };
    }),
  }));
}

/** Fills in a thumbnail that arrived after the import finished, if the media still exist and have none. */
export function applyLateThumbnail(set: MediaSet, get: MediaGet, id: string, late: Promise<string | undefined>): void {
  void late.then((url) => {
    if (!url) return;
    const media = get().files.find((candidate) => candidate.id === id);
    if (!media) {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url);
      return;
    }
    if (media.thumbnailUrl) return;
    log.info(`Late thumbnail filled in: ${media.name}`);
    set((state) => ({
      files: state.files.map((candidate) => (
        candidate.id === id && !candidate.thumbnailUrl ? { ...candidate, thumbnailUrl: url } : candidate
      )),
    }));
  });
}
