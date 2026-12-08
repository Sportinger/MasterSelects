import { videoFrameLayerSource } from '../../texture/videoFrameLayerSource';
import type { Layer, LayerRenderData } from '../../core/types';
import type { LayerCollectorDeps } from '../LayerCollector';
import { getOrientedVideoDimensions } from '../../webcodecs/videoTrackOrientation';

export function collectNativeDecoderFrame(
  layer: Layer,
  deps: LayerCollectorDeps
): LayerRenderData | null {
  const bitmap = layer.source?.nativeDecoder?.getCurrentFrame();
  if (!bitmap) {
    return null;
  }

  const texture = deps.textureManager.createImageBitmapTexture(bitmap, layer.id);
  if (!texture) {
    return null;
  }

  return {
    layer,
    isVideo: false,
    isDynamic: true,
    externalTexture: null,
    textureView: deps.textureManager.getDynamicTextureView(layer.id) ?? texture.createView(),
    sourceWidth: bitmap.width,
    sourceHeight: bitmap.height,
    displayedMediaTime: layer.source!.nativeDecoder!.getCurrentFrameNum() / layer.source!.nativeDecoder!.fps,
    targetMediaTime: layer.source?.mediaTime,
  };
}

export function collectParallelVideoFrame(
  layer: Layer,
  deps: LayerCollectorDeps
): LayerRenderData | null {
  const frame = layer.source?.videoFrame;
  if (!frame) {
    return null;
  }

  const source = videoFrameLayerSource(deps.textureManager, frame, layer.id, layer.source?.videoRotation);
  if (!source) {
    return null;
  }

  const displaySize = getOrientedVideoDimensions(
    frame.displayWidth,
    frame.displayHeight,
    layer.source?.videoRotation ?? 0,
  );

  return {
    layer,
    ...source,
    sourceWidth: displaySize.width,
    sourceHeight: displaySize.height,
    displayedMediaTime: frame.timestamp / 1_000_000,
    targetMediaTime: layer.source?.targetMediaTime ?? layer.source?.mediaTime,
  };
}
