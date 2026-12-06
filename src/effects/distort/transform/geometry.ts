// Geometry of the Transform effect, in frame units: x and y in frame heights from the pivot, y down,
// depth away from the viewer. Signs follow the Transform tab (rotation counterclockwise, a positive
// Yaw turns the right side away, a positive Pitch brings the top closer).

export type TransformParams = Record<string, number | boolean | string>;
/** Row-major 3x3 matrix on homogeneous frame UV. */
export type Matrix3 = [number, number, number, number, number, number, number, number, number];
export interface TransformPoint { x: number; y: number }

/** Distance of the viewer in frame heights: how strong Pitch and Yaw look. */
const VIEW_DISTANCE = 2;
const radians = (degrees: number) => degrees * Math.PI / 180;
export const transformNumber = (value: unknown, fallback: number) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;

export function multiply3(a: Matrix3, b: Matrix3): Matrix3 {
  return Array.from({ length: 9 }, (_, i) => {
    const row = Math.floor(i / 3) * 3, column = i % 3;
    return a[row] * b[column] + a[row + 1] * b[column + 3] + a[row + 2] * b[column + 6];
  }) as Matrix3;
}

/** The true inverse (its sign tells which points lie behind the viewer), or null when nothing is left to see. */
export function invert3(m: Matrix3): Matrix3 | null {
  const c0 = m[4] * m[8] - m[5] * m[7], c1 = m[5] * m[6] - m[3] * m[8], c2 = m[3] * m[7] - m[4] * m[6];
  const det = m[0] * c0 + m[1] * c1 + m[2] * c2;
  if (!(Math.abs(det) > 1e-7)) return null;
  return [c0, m[2] * m[7] - m[1] * m[8], m[1] * m[5] - m[2] * m[4],
    c1, m[0] * m[8] - m[2] * m[6], m[2] * m[3] - m[0] * m[5],
    c2, m[1] * m[6] - m[0] * m[7], m[0] * m[4] - m[1] * m[3]].map(value => value / det) as Matrix3;
}

export function apply3(m: Matrix3, { x, y }: TransformPoint): TransformPoint {
  const w = m[6] * x + m[7] * y + m[8];
  return { x: (m[0] * x + m[1] * y + m[2]) / w, y: (m[3] * x + m[4] * y + m[5]) / w };
}

/** Where a point of the incoming frame (UV) lands. `center` is the middle of the picture, Anchor moves the pivot from there. */
export function transformMatrix(params: TransformParams, aspect: number, center: TransformPoint = { x: 0.5, y: 0.5 }): Matrix3 {
  const value = (key: string, fallback: number) => transformNumber(params[key], fallback);
  const zoom = value('zoom', 1);
  const sx = zoom * value('zoomX', 1) * (params.flipX === true ? -1 : 1);
  const sy = zoom * value('zoomY', 1) * (params.flipY === true ? -1 : 1);
  const spin = radians(value('rotation', 0)), pitch = radians(value('pitch', 0)), yaw = radians(value('yaw', 0));
  const project = (x: number, y: number): [number, number, number] => {
    const turnedX = x * Math.cos(spin) + y * Math.sin(spin), turnedY = y * Math.cos(spin) - x * Math.sin(spin);
    const depth = turnedY * Math.sin(pitch);
    return [turnedX * Math.cos(yaw) - depth * Math.sin(yaw), turnedY * Math.cos(pitch),
      (turnedX * Math.sin(yaw) + depth * Math.cos(yaw)) / VIEW_DISTANCE];
  };
  const [ax, ay, aw] = project(sx, 0), [bx, by, bw] = project(0, sy);
  const pivot = { x: center.x + value('anchorX', 0), y: center.y + value('anchorY', 0) };
  const toLocal: Matrix3 = [aspect, 0, -pivot.x * aspect, 0, 1, -pivot.y, 0, 0, 1];
  const toFrame: Matrix3 = [1 / aspect, 0, pivot.x + value('positionX', 0), 0, 1, pivot.y + value('positionY', 0), 0, 0, 1];
  return multiply3(toFrame, multiply3([ax, bx, 0, ay, by, 0, aw, bw, 1], toLocal));
}
