import { describe, expect, it } from 'vitest';
import { resolveVideoCanBeTransparent } from '../../src/services/mediaMetadata/videoAlphaCapability';

describe('resolveVideoCanBeTransparent', () => {
  it('keeps a probed true for any codec', () => {
    expect(resolveVideoCanBeTransparent('avc1', true)).toBe(true);
  });

  it('reports opaque only for codecs without an alpha plane', () => {
    expect(resolveVideoCanBeTransparent('avc1', false)).toBe(false);
    expect(resolveVideoCanBeTransparent('apch', undefined)).toBe(false);
  });

  it('does not trust the probe for alpha-capable codecs it cannot read', () => {
    expect(resolveVideoCanBeTransparent('ap4h', false)).toBeUndefined();
    expect(resolveVideoCanBeTransparent('ap4x', false)).toBeUndefined();
    expect(resolveVideoCanBeTransparent('hap5', false)).toBeUndefined();
    expect(resolveVideoCanBeTransparent(undefined, false)).toBeUndefined();
  });

  it('uses the probe for VP8/VP9, which it really inspects', () => {
    expect(resolveVideoCanBeTransparent('vp09', false)).toBe(false);
  });
});
