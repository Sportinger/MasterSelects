// DXV codec core: reads and writes the frames of the DXV texture codec
// (Resolume's GPU codec, FourCC DXD3/DXDI) without any editor dependency.
// Files ported from FFmpeg carry their own license header (LGPL-2.1-or-later,
// texture blocks MIT); see THIRD_PARTY_NOTICES.md.

export {
  DxvDecoder,
  decodeDxvFrame,
  dxvPlanesToRgba,
  dxvTexturesToPlanes,
  type DecodedDxvFrame,
  type DxvPlanes,
} from './codec';
export { DxvDxt1Packer, encodeDxvDxt1Frame } from './compress';
export { DxvDataError } from './decompress';
export { DxvDxt5Packer, encodeDxvDxt5Frame } from './compressDxt5';
export { DxvDxt1Encoder, DxvDxt5Encoder, dxvEncodedSize, padDxt1Blocks, padDxvBlocks } from './encoder';
export {
  DXV_HEADER_LENGTH,
  buildDxvFrame,
  dxvCodedSize,
  parseDxvFrame,
  peekDxvTextureFormat,
  type DxvCompression,
  type DxvFrameTextures,
} from './frame';
export {
  DXV_FOURCCS,
  DXV_MAX_DIMENSION,
  DXV_TAG_DXT1,
  DXV_TAG_DXT5,
  DXV_TAG_YCG6,
  DXV_TAG_YG10,
  DXV_TEXTURE_FORMATS,
  DXV_WRITE_FOURCC,
  dxvFourCC,
  dxvFourCCLabel,
  dxvTextureHasAlpha,
  dxvTextureLabel,
  isDxvFourCC,
  type DxvFourCC,
  type DxvTextureFormat,
} from './formats';
