import { expect, it, vi } from 'vitest';
import type { MediaFile } from '../../src/stores/mediaStore/types';
import { readConnectedProxyState } from '../../src/services/project/load/connectedProxyState';

const frames = vi.hoisted(() => vi.fn());
vi.mock('../../src/services/project/ProjectFileService', () => ({
  projectFileService: { getProxyFrameIndices: frames, hasProxyAudio: async (key: string) => key === 'audio-a' },
}));

it('restores complete proxy packs and audio only for the still connected source', async () => {
  const source = {
    file: new File(['a'], 'take.mp4'), id: 'media', type: 'video', duration: 1, fps: 3,
    fileHash: 'a', audioProxyStorageKey: 'audio-a', proxyStatus: 'none', audioProxyStatus: 'none',
  } as MediaFile;
  frames.mockResolvedValueOnce(new Set([0, 1, 2]));
  const apply = await readConnectedProxyState(source);
  expect(frames).toHaveBeenCalledWith('a');
  expect(apply?.(source)).toMatchObject({ proxyStatus: 'ready', proxyFrameCount: 3, audioProxyStatus: 'ready' });
  const replaced = { ...source, file: new File(['b'], 'take.mp4') };
  expect(apply?.(replaced)).toBe(replaced);
  expect(apply?.({ ...source, proxyStatus: 'generating' })).toMatchObject({ proxyStatus: 'generating' });
  frames.mockResolvedValueOnce(new Set([0, 2, 3]));
  const partial = await readConnectedProxyState(source);
  expect(partial?.(source)).toMatchObject({ proxyStatus: 'none', audioProxyStatus: 'ready' });
});
