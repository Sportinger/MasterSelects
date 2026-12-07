import { describe, expect, it, vi } from 'vitest';
import { SharedParsedSources } from '../../src/engine/parallelDecode/sharedSources';

const clip = (clipId: string, sourceKey: string | undefined, loadFileData: () => Promise<ArrayBuffer>) => ({
  clipId, clipName: clipId, sourceKey, loadFileData,
  startTime: 0, duration: 1, inPoint: 0, outPoint: 1, reversed: false, speed: 1,
});

describe('shared parsed sources', () => {
  it('reads and parses a file once for all clips that play it, until the last one is released', async () => {
    const load = vi.fn(async () => new ArrayBuffer(8));
    const parse = vi.fn(async () => ({ samples: [] }) as never);
    const sources = new SharedParsedSources(parse);
    const a = clip('a', 'media:1', load);
    const b = clip('b', 'media:1', load);
    expect(await sources.acquire(a)).toBe(await sources.acquire(b));
    expect(load).toHaveBeenCalledTimes(1);
    sources.release(a);
    await sources.acquire(a);
    expect(load).toHaveBeenCalledTimes(1);
    sources.release(a);
    sources.release(b);
    await sources.acquire(a);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('keeps clips without a source key apart and retries after a failed read', async () => {
    const load = vi.fn<() => Promise<ArrayBuffer>>().mockRejectedValueOnce(new Error('gone')).mockResolvedValue(new ArrayBuffer(8));
    const sources = new SharedParsedSources(async () => ({ samples: [] }) as never);
    await expect(sources.acquire(clip('a', undefined, load))).rejects.toThrow('gone');
    expect(await sources.acquire(clip('a', undefined, load))).not.toBe(await sources.acquire(clip('b', undefined, load)));
    expect(load).toHaveBeenCalledTimes(3);
  });
});
