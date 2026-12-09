// Projection-type helpers shared by the splat draw and sort paths.
//
// The 3D edit views (Front, Side, Top) render with an orthographic projection; the scene
// camera is perspective. Splat projection and depth ordering differ between the two.

/** True for an orthographic projection (column-major, no perspective divide: w stays 1). */
export function isOrthographicProjection(projection: ArrayLike<number>): boolean {
  return projection[11] === 0 && projection[15] === 1;
}

/**
 * View matrix for the splat depth sort. The sort key is the radial distance to the eye, which is
 * right for a perspective camera. An orthographic view has no eye point: its order is view depth.
 * Zeroing the view matrix's x and y rows turns that radial key into view depth, so the GPU and
 * worker sorts need no second key.
 */
export function splatSortViewMatrix(
  view: Float32Array,
  projection: ArrayLike<number>,
  out: Float32Array = new Float32Array(16),
): Float32Array {
  if (!isOrthographicProjection(projection)) return view;
  out.set(view);
  for (let column = 0; column < 4; column += 1) {
    out[column * 4] = 0;
    out[column * 4 + 1] = 0;
  }
  return out;
}
