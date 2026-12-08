/** DOM typings lag behind Chromium's high-bit-depth formats (I422P10 etc.). */
export type LibavPixelFormatName = 'I420' | 'I422' | 'I420P10' | 'I422P10';

export interface LibavPixelLayout {
  format: LibavPixelFormatName;
  bytesPerSample: 1 | 2;
  chromaHeightDivisor: 1 | 2;
  sourceBytesPerSample: 1 | 2;
  /** The format itself says full range, whatever the container's color tags say. */
  fullRange?: true;
}

export interface LibavPixelFormatIds {
  _dec_pix_fmt_yuv422p10(): number;
  _dec_pix_fmt_yuv422p(): number;
  _dec_pix_fmt_yuv420p10(): number;
  _dec_pix_fmt_yuv420p(): number;
}

/**
 * libavcodec reports 8-bit full-range video (phone screen recordings, many cameras) as its own "J" formats.
 * The planes are the same as in the limited-range ones. Values of FFmpeg's public AVPixelFormat enum, which
 * only ever grows at its end.
 */
const AV_PIX_FMT_YUVJ420P = 12;
const AV_PIX_FMT_YUVJ422P = 13;

export function createLibavPixelLayouts(ids: LibavPixelFormatIds): Map<number, LibavPixelLayout> {
  const i420: LibavPixelLayout = { format: 'I420', bytesPerSample: 1, chromaHeightDivisor: 2, sourceBytesPerSample: 1 };
  const i422: LibavPixelLayout = { format: 'I422', bytesPerSample: 1, chromaHeightDivisor: 1, sourceBytesPerSample: 1 };
  return new Map<number, LibavPixelLayout>([
    [ids._dec_pix_fmt_yuv422p(), i422],
    [ids._dec_pix_fmt_yuv420p(), i420],
    [ids._dec_pix_fmt_yuv422p10(), { format: 'I422P10', bytesPerSample: 2, chromaHeightDivisor: 1, sourceBytesPerSample: 2 }],
    [ids._dec_pix_fmt_yuv420p10(), { format: 'I420P10', bytesPerSample: 2, chromaHeightDivisor: 2, sourceBytesPerSample: 2 }],
    [AV_PIX_FMT_YUVJ420P, { ...i420, fullRange: true }],
    [AV_PIX_FMT_YUVJ422P, { ...i422, fullRange: true }],
  ]);
}
