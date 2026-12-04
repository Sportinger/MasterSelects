import type {
  SceneCamera,
  ScenePlaneLayer,
  SceneSourceRect,
} from '../../scene/types';
import {
  PLANE_UNIFORM_SIZE,
  WORLD_HEIGHT,
} from './constants';
import { calculateSourcePixelScale } from '../../../utils/sourcePixelScale';

export function buildPlaneUniformData(
  mvp: Float32Array,
  opacity: number,
  forceOpaqueAlpha: boolean,
  hasMask: boolean,
  maskInvert: boolean,
  surface?: ScenePlaneLayer['surfacePlan'],
  sourceRect?: SceneSourceRect,
): Float32Array {
  const data = new Float32Array(PLANE_UNIFORM_SIZE / 4);
  data.set(mvp, 0);
  data[16] = opacity;
  data[17] = forceOpaqueAlpha ? 1 : 0;
  data[18] = hasMask ? 1 : 0;
  data[19] = maskInvert ? 1 : 0;
  data.set(composeSourceRectUv(surface?.uv ?? [1, 1, 0, 0], sourceRect), 20);
  data.set([...(surface?.tint ?? [1, 1, 1]), surface?.textured === false ? 0 : 1], 24);
  return data;
}

/**
 * UV transform (scale.xy, offset.zw; sampled at uv * scale + offset) restricted to a source
 * region: the surface UV transform acts inside the region instead of on the whole source.
 */
export function composeSourceRectUv(
  uv: readonly [number, number, number, number],
  sourceRect?: SceneSourceRect,
): [number, number, number, number] {
  if (!sourceRect) return [uv[0], uv[1], uv[2], uv[3]];
  return [
    uv[0] * sourceRect.width,
    uv[1] * sourceRect.height,
    sourceRect.x + uv[2] * sourceRect.width,
    sourceRect.y + uv[3] * sourceRect.height,
  ];
}

/** Pixel size the plane represents: the whole source, or its source region. */
export function resolvePlaneSourceSize(layer: Pick<ScenePlaneLayer, 'sourceWidth' | 'sourceHeight' | 'sourceRect'>): {
  width: number;
  height: number;
} {
  return {
    width: layer.sourceWidth * (layer.sourceRect?.width ?? 1),
    height: layer.sourceHeight * (layer.sourceRect?.height ?? 1),
  };
}

/** Model matrix of a plane: its world matrix times the size that fits the source into the frame; the quad spans ±0.5. */
export function buildPlaneModelMatrix(layer: ScenePlaneLayer, camera: Pick<SceneCamera, 'viewport' | 'referenceSize'>): Float32Array {
  return multiplyMat4(layer.worldMatrix, createPlaneScaleMatrix(layer, camera.viewport, camera.referenceSize ?? camera.viewport));
}

export function buildPlaneMvp(layer: ScenePlaneLayer, camera: SceneCamera): Float32Array {
  const planeScale = createPlaneScaleMatrix(
    layer,
    camera.viewport,
    camera.referenceSize ?? camera.viewport,
  );
  const modelMatrix = multiplyMat4(layer.worldMatrix, planeScale);
  const viewProjection = multiplyMat4(camera.projectionMatrix, camera.viewMatrix);
  return multiplyMat4(viewProjection, modelMatrix);
}

function createPlaneScaleMatrix(
  layer: ScenePlaneLayer,
  viewport: { width: number; height: number },
  referenceSize: { width: number; height: number },
): Float32Array {
  const outputAspect = viewport.width / Math.max(viewport.height, 1);
  // A source region keeps the source's pixel density: the plane shrinks to the region.
  const source = resolvePlaneSourceSize(layer);
  const sourceAspect = source.width / Math.max(source.height, 1e-6);
  const sourcePixelScale = calculateSourcePixelScale(
    source.width,
    source.height,
    referenceSize.width,
    referenceSize.height,
  );
  let planeWidth: number;
  let planeHeight: number;

  if (sourceAspect >= outputAspect) {
    planeWidth = WORLD_HEIGHT * outputAspect * sourcePixelScale;
    planeHeight = planeWidth / Math.max(sourceAspect, 1e-6);
  } else {
    planeHeight = WORLD_HEIGHT * sourcePixelScale;
    planeWidth = planeHeight * sourceAspect;
  }

  return new Float32Array([
    planeWidth * (layer.surfacePlan?.width ?? 1), 0, 0, 0,
    0, planeHeight * (layer.surfacePlan?.height ?? 1), 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);
}

function multiplyMat4(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        sum += a[k * 4 + row] * b[col * 4 + k];
      }
      out[col * 4 + row] = sum;
    }
  }
  return out;
}
