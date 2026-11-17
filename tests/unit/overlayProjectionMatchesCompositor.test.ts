import { describe, expect, it } from 'vitest';
import { projectLayerUvToCanvas, unprojectCanvasToLayerUv, type LayerUvProjectionParams } from '../../src/components/preview/editModeOverlayMath';
import { getClipProjectionParams } from '../../src/components/preview/maskOverlay/maskOverlayProjectionPlans';
import { calculateSourcePixelScale } from '../../src/utils/sourcePixelScale';

/** composite.wgsl fragmentMain for a Z rotation without depth: output pixel -> source UV. */
function compositorSourceUv(canvasX: number, canvasY: number, p: LayerUvProjectionParams & { rotationZ: number }) {
  const outputAspect = p.outputWidth / p.outputHeight;
  const sourceAspect = p.sourceWidth / p.sourceHeight;
  const pixelScale = calculateSourcePixelScale(p.sourceWidth, p.sourceHeight, p.outputWidth, p.outputHeight);
  let x = canvasX / p.canvasWidth - 0.5 - p.position.x * 0.5;
  let y = (canvasY / p.canvasHeight - 0.5 - p.position.y * 0.5) / outputAspect;
  const c = Math.cos(p.rotationZ), s = Math.sin(p.rotationZ);
  [x, y] = [x * c - y * s, x * s + y * c];
  y *= outputAspect;
  x /= p.scale.x * pixelScale;
  y /= p.scale.y * pixelScale;
  const aspectRatio = sourceAspect / outputAspect;
  if (aspectRatio > 1) y *= aspectRatio; else x /= aspectRatio;
  return { x: x + 0.5, y: y + 0.5 };
}

describe('overlay projection matches the compositor', () => {
  const cases = [
    { name: 'rotated camera (Totale, 181 degrees)', position: { x: 0, y: 0 }, scale: { x: 1, y: 1 }, deg: 181, source: [3840, 2160] },
    { name: 'moved and scaled clip', position: { x: 0.3, y: -0.2 }, scale: { x: 1.6, y: 1.6 }, deg: 0, source: [1920, 1080] },
    { name: 'moved, scaled, rotated, other aspect', position: { x: -0.25, y: 0.15 }, scale: { x: 1.2, y: 0.9 }, deg: 23, source: [1080, 1350] },
  ];
  for (const testCase of cases) {
    it(`puts an outline where the effect applies: ${testCase.name}`, () => {
      const params = getClipProjectionParams({
        layer: undefined,
        transform: {
          opacity: 1, blendMode: 'normal',
          position: { ...testCase.position, z: 0 }, scale: testCase.scale, rotation: { x: 0, y: 0, z: testCase.deg },
        } as never,
        canvasWidth: 1920, canvasHeight: 1080,
        sourceSize: { width: testCase.source[0], height: testCase.source[1] },
      })!;
      for (const uv of [{ x: 0.52, y: 0.4 }, { x: 0.1, y: 0.85 }, { x: 0.9, y: 0.2 }]) {
        const canvas = projectLayerUvToCanvas(uv, params);
        const back = compositorSourceUv(canvas.x, canvas.y, { ...params, rotationZ: (testCase.deg * Math.PI) / 180 });
        expect(back.x).toBeCloseTo(uv.x, 4);
        expect(back.y).toBeCloseTo(uv.y, 4);
        const unprojected = unprojectCanvasToLayerUv(canvas, params);
        expect(unprojected.x).toBeCloseTo(uv.x, 3);
        expect(unprojected.y).toBeCloseTo(uv.y, 3);
      }
    });
  }

  it('has no projection without a transform or layer', () => {
    expect(getClipProjectionParams({ layer: undefined, transform: undefined, canvasWidth: 10, canvasHeight: 10 })).toBeNull();
  });
});
