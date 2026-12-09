// DXV formats: QuickTime FourCCs, texture tags and their properties.
// DXV is the GPU texture codec of the Resolume media server software; the
// names here only describe the format.

/** Texture tag of a version 3 frame, as FFmpeg's MKBETAG('D','X','T','1'). */
function tag(text: string): number {
  return ((text.charCodeAt(0) << 24) | (text.charCodeAt(1) << 16) | (text.charCodeAt(2) << 8) | text.charCodeAt(3)) >>> 0;
}

export const DXV_TAG_DXT1 = tag('DXT1');
export const DXV_TAG_DXT5 = tag('DXT5');
export const DXV_TAG_YCG6 = tag('YCG6');
export const DXV_TAG_YG10 = tag('YG10');

/**
 * Texture layouts: `dxt1` normal quality, `dxt5` normal quality with
 * (premultiplied) alpha, `ycg6` high quality, `yg10` high quality with alpha.
 */
export type DxvTextureFormat = 'dxt1' | 'dxt5' | 'ycg6' | 'yg10';

export const DXV_TEXTURE_FORMATS: readonly DxvTextureFormat[] = ['dxt1', 'dxt5', 'ycg6', 'yg10'];

/** Sample-description FourCCs: DXD3 for DXV 3, DXDI for the older versions. */
export const DXV_FOURCCS = ['DXD3', 'DXDI'] as const;
export type DxvFourCC = (typeof DXV_FOURCCS)[number];

/** FourCC the encoder writes. */
export const DXV_WRITE_FOURCC: DxvFourCC = 'DXD3';

/** Normalized DXV FourCC of a container codec id ('DXD3', 'dxd3', 'dxdi', ...), or undefined. */
export function dxvFourCC(codecId: unknown): DxvFourCC | undefined {
  if (typeof codecId !== 'string') return undefined;
  const upper = codecId.trim().toUpperCase();
  return (DXV_FOURCCS as readonly string[]).includes(upper) ? upper as DxvFourCC : undefined;
}

export function isDxvFourCC(codecId: unknown): boolean {
  return dxvFourCC(codecId) !== undefined;
}

/** Display name of a DXV container codec id ('DXV 3', 'DXV 2'), or undefined. */
export function dxvFourCCLabel(codecId: unknown): string | undefined {
  switch (dxvFourCC(codecId)) {
    case 'DXD3': return 'DXV 3';
    case 'DXDI': return 'DXV 2';
    default: return undefined;
  }
}

export function dxvTextureHasAlpha(format: DxvTextureFormat): boolean {
  return format === 'dxt5' || format === 'yg10';
}

export function dxvTextureLabel(format: DxvTextureFormat): string {
  switch (format) {
    case 'dxt1': return 'DXV Normal Quality';
    case 'dxt5': return 'DXV Normal Quality, Alpha';
    case 'ycg6': return 'DXV High Quality';
    case 'yg10': return 'DXV High Quality, Alpha';
  }
}

/** Largest frame side the decoder accepts. */
export const DXV_MAX_DIMENSION = 16384;
