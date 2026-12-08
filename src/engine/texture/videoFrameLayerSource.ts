import type { TextureManager } from './TextureManager';

export type VideoFrameLayerSource =
  | { isVideo: true; externalTexture: GPUExternalTexture; textureView: null }
  | { isVideo: false; externalTexture: null; textureView: GPUTextureView };

/** A decoded frame as a layer source: imported zero-copy, or copied upright when this device cannot import it. */
export function videoFrameLayerSource(
  textures: TextureManager,
  frame: VideoFrame,
  key: string,
  rotation = 0,
): VideoFrameLayerSource | null {
  const externalTexture = textures.importVideoTexture(frame);
  if (externalTexture) return { isVideo: true, externalTexture, textureView: null };
  const textureView = textures.copyVideoFrameTexture?.(frame, key, rotation);
  return textureView ? { isVideo: false, externalTexture: null, textureView } : null;
}
