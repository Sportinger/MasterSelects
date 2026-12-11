import { describe, expect, it, vi } from 'vitest';
import { bindNestedCodecProviderSource } from '../../src/stores/timeline/nestedComposition/nestedCodecRuntimeBinding';
import { isProviderBackedRuntimeSource } from '../../src/services/mediaRuntime/runtimePlayback';
import { releaseClipSourceRuntime } from '../../src/services/mediaRuntime/clipBindings';
import { useMediaStore } from '../../src/stores/mediaStore';
import type { MediaFile } from '../../src/stores/mediaStore/types';

const dataOnly = (mediaFileId: string) => ({ type: 'video' as const, mediaFileId, naturalDuration: 4 });
const file = (name: string) => new File([new Uint8Array(16)], name, { type: 'video/quicktime' });

describe('nested codec runtime binding', () => {
  it('binds HAP, HAP Q and ProRes nested clips to their media runtime so the codec provider decodes them', () => {
    const media = ([['hap', 'Hap1'], ['hapq', 'HapY'], ['prores', 'apcn']] as const)
      .map(([id, codec]) => ({ id, codec, file: file(`${id}.mov`) }));
    // The runtime reads the codec from the media store, as in the editor.
    // (tests/setup.ts mocks the media store; give it these files.)
    const files = media.map(({ id, codec, file: f }) =>
      ({ id: `media-${id}`, name: f.name, type: 'video', file: f, videoCodecId: codec }) as unknown as MediaFile);
    vi.mocked(useMediaStore.getState).mockReturnValue({ files } as unknown as ReturnType<typeof useMediaStore.getState>);
    for (const { id, codec, file: mediaFile } of media) {
      const clipId = `nested-${id}`;
      const source = bindNestedCodecProviderSource(clipId, dataOnly(`media-${id}`),
        { id: `media-${id}`, file: mediaFile, videoCodecId: codec });
      expect(source?.runtimeSourceId, codec).toBeTruthy();
      expect(source?.runtimeSessionKey, codec).toBe(`interactive:${clipId}`);
      expect(isProviderBackedRuntimeSource(source), codec).toBe(true);
      releaseClipSourceRuntime({ id: clipId, source });
    }
  });

  it('keeps media an HTML element can play data-only (VP9, H.264)', () => {
    for (const codec of ['vp09.00.10.08', 'avc1.64001f']) {
      const source = dataOnly('media-browser');
      expect(bindNestedCodecProviderSource('nested-browser', source,
        { id: 'media-browser', file: file('clip.webm'), videoCodecId: codec })).toBe(source);
    }
  });

  it('leaves a clip without its file data-only until the media is relinked', () => {
    const source = dataOnly('media-offline');
    expect(bindNestedCodecProviderSource('nested-offline', source, { id: 'media-offline', videoCodecId: 'Hap1' })).toBe(source);
  });
});
