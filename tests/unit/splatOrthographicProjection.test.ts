import { describe, expect, it } from 'vitest';

import shaderSource from '../../src/engine/gaussian/shaders/gaussianSplat.wgsl?raw';
import { isOrthographicProjection, splatSortViewMatrix } from '../../src/engine/gaussian/core/splatProjection';
import { sortSplatOrderByDepth } from '../../src/engine/gaussian/core/splatOrderSortCore.ts';
import { orthographic, perspective } from '../../src/engine/scene/cameraUtils/projectionMatrices';

// Eye on +Z looking down -Z (view = translate(0, 0, -10)), as the Front edit view does.
const VIEW = new Float32Array([
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0, -10, 1,
]);
const PERSPECTIVE = perspective(Math.PI / 3, 16 / 9, 0.1, 1000);
const ORTHOGRAPHIC = orthographic(-8, 8, -4.5, 4.5, 0.1, 1000);

// A is near in depth but far off-axis; B is deeper on the axis. Radial distance says A is
// farther, view depth says B is farther.
const CENTERS = new Float32Array([
  20, 0, 5, // A: view depth 5, radial distance ~20.6
  0, 0, -2, // B: view depth 12, radial distance 12
]);

describe('splat orthographic projection', () => {
  it('tells the edit views orthographic projection from the camera perspective', () => {
    expect(isOrthographicProjection(ORTHOGRAPHIC)).toBe(true);
    expect(isOrthographicProjection(PERSPECTIVE)).toBe(false);
  });

  it('keeps the radial sort for a perspective camera', () => {
    expect(splatSortViewMatrix(VIEW, PERSPECTIVE)).toBe(VIEW);
    const { order } = sortSplatOrderByDepth(CENTERS, VIEW, 2);
    expect([...order]).toEqual([0, 1]);
  });

  it('sorts an orthographic view back to front by view depth', () => {
    const sortView = splatSortViewMatrix(VIEW, ORTHOGRAPHIC);
    expect(sortView).not.toBe(VIEW);
    expect([...VIEW]).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -10, 1]);
    const { order } = sortSplatOrderByDepth(CENTERS, sortView, 2);
    expect([...order]).toEqual([1, 0]);
  });

  it('projects splats with a constant Jacobian and no eye-distance cut in orthographic views', () => {
    expect(shaderSource).toContain('return camera.projection[2][3] == 0.0 && camera.projection[3][3] == 1.0;');
    expect(shaderSource).toContain('let jx = select(focal.x / safeZ, focal.x, orthographic);');
    expect(shaderSource).toContain('let j2x = select(-jx / safeZ * meanCam.x, 0.0, orthographic);');
    expect(shaderSource).toContain('if (!orthographic && (viewDepth <= nearDepth || viewDepth >= farDepth))');
    expect(shaderSource).toContain('projectCovariance(covWorld, meanCam, focal, orthographic)');
  });
});
