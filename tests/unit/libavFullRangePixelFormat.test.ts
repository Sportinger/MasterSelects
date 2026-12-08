// @vitest-environment node
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createLibavPixelLayouts, type LibavPixelFormatIds } from '../../src/services/mediaRuntime/codec/libavPixelLayouts';

interface Decoder extends LibavPixelFormatIds {
  HEAPU8: Uint8Array;
  _dec_open(name: number, extra: number, extraSize: number, threads: number): number;
  _dec_send(dec: number, data: number, size: number, pts: number): number;
  _dec_receive(dec: number): number;
  _dec_pix_fmt(dec: number): number;
  _dec_plane(dec: number, index: number): number;
  _dec_close(dec: number): void;
  _dec_malloc(size: number): number;
}

/** One white 64x64 HEVC picture flagged full range, as iPhone screen recordings are (x265, Annex B). */
const FULL_RANGE_HEVC = 'AAAAAUABDAH//wFgAAADAJAAAAMAAAMAHpWYCQAAAAFCAQEBYAAAAwCQAAADAAADAB6gIIEFllZpJMrwFsCAAAADAIAAAAMAhAAAAAFEAcFytCJAAAABKAGvE4DmaOO//YLPx/bP';

// Production (iPhone, 3.4.4): "Unsupported libavcodec pixel format 12", so the recording had no picture.
describe('full-range video in the software decoder', () => {
  it('maps the format the shipped decoder reports and keeps it full range', async () => {
    const url = pathToFileURL(resolve('public/wasm/libavcodec/libavcodec.js')).href;
    const decoder = await ((await import(/* @vite-ignore */ url)) as { default: () => Promise<Decoder> }).default();
    const put = (bytes: Uint8Array) => { const at = decoder._dec_malloc(bytes.length); decoder.HEAPU8.set(bytes, at); return at; };
    const packet = new Uint8Array(Buffer.from(FULL_RANGE_HEVC, 'base64'));
    const handle = decoder._dec_open(put(new TextEncoder().encode('hevc\0')), 0, 0, 1);
    expect(decoder._dec_send(handle, put(packet), packet.length, 0)).toBe(0);
    decoder._dec_send(handle, 0, 0, 0);
    expect(decoder._dec_receive(handle)).toBe(0);
    expect(createLibavPixelLayouts(decoder).get(decoder._dec_pix_fmt(handle))).toMatchObject({ format: 'I420', fullRange: true });
    // White is 255 in full range; read as limited range it would clip everything above 235.
    expect(decoder.HEAPU8[decoder._dec_plane(handle, 0)]).toBeGreaterThan(250);
    decoder._dec_close(handle);
  });
});
