/** Camera position from a rigid column-major view matrix: -Rᵀ·t. */
export function cameraPositionFromView(view: Float32Array): [number, number, number] {
  const t = [view[12], view[13], view[14]];
  return [0, 1, 2].map(axis => -(view[axis * 4] * t[0] + view[axis * 4 + 1] * t[1] + view[axis * 4 + 2] * t[2])) as [number, number, number];
}
