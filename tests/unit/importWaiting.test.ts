import { describe, expect, it } from 'vitest';
import { applyLateThumbnail, showImportWaiting } from '../../src/stores/mediaStore/slices/fileImport/importWaiting';
import type { MediaFile, MediaState } from '../../src/stores/mediaStore/types';

function store(files: Partial<MediaFile>[]) {
  let state = { files: files as MediaFile[] } as MediaState;
  const set = (partial: Partial<MediaState> | ((current: MediaState) => Partial<MediaState>)) => {
    state = { ...state, ...(typeof partial === 'function' ? partial(state) : partial) };
  };
  return { set, get: () => state };
}

describe('import waiting and late thumbnails', () => {
  it('shows the waited-on phases only on the importing entry of the same source and clears them', () => {
    const file = new File(['a'], 'a.png');
    const other = new File(['b'], 'a.png');
    const { set, get } = store([
      { id: 'm1', name: 'a.png', file, isImporting: true },
      { id: 'm1', name: 'a.png', file: other, isImporting: true },
    ]);
    showImportWaiting(set, 'm1', file, ['thumbnail_store']);
    expect(get().files.map((entry) => entry.importWaitingOn)).toEqual([['thumbnail_store'], undefined]);
    showImportWaiting(set, 'm1', file, []);
    expect(get().files[0]).not.toHaveProperty('importWaitingOn');
  });

  it('fills in a late thumbnail once, never adds an entry and never replaces an existing thumbnail', async () => {
    const { set, get } = store([
      { id: 'm1', name: 'a.png', thumbnailUrl: undefined },
      { id: 'm2', name: 'b.png', thumbnailUrl: 'blob:kept' },
    ]);
    applyLateThumbnail(set, get, 'm1', Promise.resolve('blob:late'));
    applyLateThumbnail(set, get, 'm2', Promise.resolve('blob:other'));
    applyLateThumbnail(set, get, 'gone', Promise.resolve('blob:orphan'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(get().files).toHaveLength(2);
    expect(get().files.map((entry) => entry.thumbnailUrl)).toEqual(['blob:late', 'blob:kept']);
  });
});
