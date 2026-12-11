import { readFile } from 'node:fs/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadMp4ForWebCodecs } from '../../src/engine/webcodecs/mp4DemuxLoader';

afterEach(() => vi.unstubAllGlobals());

describe('MP4 decoder selection', () => {
  it.each([undefined, 'prefer-software', 'prefer-hardware'] as const)(
    'checks the requested %s acceleration and falls back when the browser has no hardware decoder',
    async (hardwareAcceleration) => {
      // Chrome on Linux without VA-API: prefer-hardware unsupported, the other modes supported.
      const isConfigSupported = vi.fn(async (config: VideoDecoderConfig) => ({
        config,
        supported: config.hardwareAcceleration !== 'prefer-hardware',
      }));
      vi.stubGlobal('VideoDecoder', { isConfigSupported });
      const file = await readFile('public/masterselects_github.mp4');
      const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
      const onTrackReady = vi.fn();
      const onConfigSupported = vi.fn();
      const onSamples = vi.fn();
      const warn = vi.fn();
      const loading = loadMp4ForWebCodecs(buffer, {
        hardwareAcceleration,
        log: { info: vi.fn(), debug: vi.fn(), warn, time: () => vi.fn() },
        onMp4FileCreated: vi.fn(),
        onTrackReady,
        onConfigSupported,
        onSamples,
        onError: vi.fn(),
      });
      await expect(loading).resolves.toBeUndefined();
      expect(onConfigSupported).toHaveBeenCalledOnce();
      expect(isConfigSupported).toHaveBeenCalledWith(expect.objectContaining({
        hardwareAcceleration: hardwareAcceleration ?? 'no-preference',
      }));
      const lastTrack = onTrackReady.mock.calls.at(-1)?.[0] as { codecConfig: VideoDecoderConfig };
      if (hardwareAcceleration === 'prefer-hardware') {
        // The decoder is configured with the fallback, and the log says so.
        expect(onTrackReady).toHaveBeenCalledTimes(2);
        expect(lastTrack.codecConfig.hardwareAcceleration).toBe('no-preference');
        expect(warn).toHaveBeenCalledWith(expect.stringMatching(/prefer-hardware is not available.*software, slower/));
      } else {
        expect(onTrackReady).toHaveBeenCalledOnce();
        expect(lastTrack.codecConfig.hardwareAcceleration).toBe(hardwareAcceleration ?? 'no-preference');
      }
      expect(onSamples).toHaveBeenCalled();
    },
  );

  it('still rejects a codec the browser cannot decode in any mode', async () => {
    vi.stubGlobal('VideoDecoder', { isConfigSupported: vi.fn(async () => ({ supported: false })) });
    const file = await readFile('public/masterselects_github.mp4');
    const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
    const onConfigSupported = vi.fn();
    await expect(loadMp4ForWebCodecs(buffer, {
      hardwareAcceleration: 'prefer-hardware',
      log: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), time: () => vi.fn() },
      onMp4FileCreated: vi.fn(), onTrackReady: vi.fn(), onConfigSupported, onSamples: vi.fn(), onError: vi.fn(),
    })).rejects.toThrow(/Codec .* not supported/);
    expect(onConfigSupported).not.toHaveBeenCalled();
  });
});
