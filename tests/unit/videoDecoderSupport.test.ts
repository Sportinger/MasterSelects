import { readFile } from 'node:fs/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadProxyVideoWithMP4Box } from '../../src/services/proxyGeneration/mp4Demuxer';
import { findSupportedVideoDecoderConfig } from '../../src/engine/webcodecs/videoDecoderSupport';
import {
  getLinuxCodecNoticeMessage,
  LINUX_CODEC_NOTICE_IDS,
} from '../../src/services/codecNotices/linuxCodecNoticePolicy';

// Measured in Chrome on Linux without VA-API (docs-media-formats, 11.12.): H.264, VP9 and AV1
// are unsupported for prefer-hardware and supported for no-preference and prefer-software.
const linuxChromeWithoutHardware = vi.fn(async (config: VideoDecoderConfig) => ({
  supported: config.hardwareAcceleration !== 'prefer-hardware',
}));

afterEach(() => vi.unstubAllGlobals());

describe('findSupportedVideoDecoderConfig', () => {
  it('falls back to software decoding when no hardware decoder exists, and says so', async () => {
    const found = await findSupportedVideoDecoderConfig(
      [{ codec: 'avc1.640032', codedWidth: 1920, codedHeight: 1080 }],
      { isConfigSupported: linuxChromeWithoutHardware },
    );
    expect(found).toEqual({
      config: { codec: 'avc1.640032', codedWidth: 1920, codedHeight: 1080, hardwareAcceleration: 'no-preference' },
      softwareFallback: true,
    });
  });

  it('keeps the hardware result, also for a later codec candidate, before any software fallback', async () => {
    const check = vi.fn(async (config: VideoDecoderConfig) => ({
      supported: config.codec === 'avc1.42001e' || config.hardwareAcceleration === 'prefer-software',
    }));
    const found = await findSupportedVideoDecoderConfig(
      [{ codec: 'avc1.640032' }, { codec: 'avc1.42001e' }],
      { isConfigSupported: check },
    );
    expect(found?.config).toEqual({ codec: 'avc1.42001e', hardwareAcceleration: 'prefer-hardware' });
    expect(found?.softwareFallback).toBe(false);
  });

  it('starts with the preferred mode and treats a throwing check as unsupported', async () => {
    const check = vi.fn(async (config: VideoDecoderConfig) => {
      if (config.hardwareAcceleration === 'prefer-software') throw new TypeError('bad config');
      return { supported: config.hardwareAcceleration === 'prefer-hardware' };
    });
    const found = await findSupportedVideoDecoderConfig([{ codec: 'vp09.00.10.08' }], {
      preferred: 'prefer-software', isConfigSupported: check,
    });
    expect(check.mock.calls.map(([config]) => config.hardwareAcceleration))
      .toEqual(['prefer-software', 'prefer-hardware']);
    expect(found).toEqual({ config: { codec: 'vp09.00.10.08', hardwareAcceleration: 'prefer-hardware' }, softwareFallback: false });
  });

  it('returns null when no mode supports any candidate', async () => {
    expect(await findSupportedVideoDecoderConfig([{ codec: 'avc1.640032' }], {
      isConfigSupported: async () => ({ supported: false }),
    })).toBeNull();
  });

  it('has a notice that names the slower software path', () => {
    expect(LINUX_CODEC_NOTICE_IDS).toContain('video-software-decode');
    expect(getLinuxCodecNoticeMessage('video-software-decode', { sourceName: 'dancer.mp4' }).body)
      .toMatch(/"dancer\.mp4" is decoded in software for proxies and scene-cut scans, which takes longer/);
  });

  it('lets proxy generation and the scene-cut scan decode without a hardware decoder (M27)', async () => {
    vi.stubGlobal('VideoDecoder', { isConfigSupported: linuxChromeWithoutHardware });
    const bytes = await readFile('public/masterselects_github.mp4');
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const file = { name: 'masterselects_github.mp4', size: buffer.byteLength, arrayBuffer: async () => buffer } as unknown as File;
    const log = { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const loaded = await loadProxyVideoWithMP4Box(file, log as never);
    expect(log.warn).not.toHaveBeenCalledWith(expect.stringMatching(/No supported decoder codec/));
    expect(loaded?.codecConfig.hardwareAcceleration).toBe('no-preference');
    expect(loaded?.softwareDecode).toBe(true);
    expect(loaded?.samples.length).toBeGreaterThan(0);
  });
});
