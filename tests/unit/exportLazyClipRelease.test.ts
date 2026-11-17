import { describe, expect, it, vi } from 'vitest';
import { releaseExportClipRuntime } from '../../src/engine/export/clipPreparation/cleanup';
import type { ExportClipState } from '../../src/engine/export/types';

describe('lazily started export clips', () => {
  it('return their session reservation when released, once', () => {
    const releaseAdmission = vi.fn();
    const state: ExportClipState = {
      clipId: 'cut-1',
      webCodecsPlayer: null,
      lastSampleIndex: 0,
      isSequential: false,
      frameProvider: { seekExact: vi.fn() } as never,
      lazyFrameProvider: { start: vi.fn(), release: vi.fn(), releaseAdmission },
    };
    releaseExportClipRuntime(state);
    releaseExportClipRuntime(state);
    expect(releaseAdmission).toHaveBeenCalledTimes(1);
    expect(state.frameProvider).toBeNull();
  });
});
