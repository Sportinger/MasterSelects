// Geometry of the 3D Morph effect: the layer's mesh as a fine, crack-free triangle soup. Each vertex
// carries a smoothed push direction (neighbouring faces move apart without tearing at hard edges) and
// the piece it belongs to when the mesh shatters.

/** Floats per vertex: position, normal, uv (as the mesh pass draws them). */
const STRIDE = 8;
/** Floats per vertex of the morph attributes: push direction + piece seed, piece center + second seed. */
const MORPH_STRIDE = 8;
const TRIANGLE_BUDGETS = [2_500, 9_000, 30_000, 80_000, 160_000] as const;
/** Above this a mesh is drawn without the morph (two vertex buffers of 96 bytes per triangle). */
export const MAX_MORPH_TRIANGLES = 1_000_000;
const DIRECTION_SMOOTHING_PASSES = 12;

export interface MorphGeometryData {
  vertices: Float32Array;
  morph: Float32Array;
  edgeIndices: Uint32Array;
  vertexCount: number;
  meanRadius: number;
  maxRadius: number;
}

function edgeLength(data: ArrayLike<number>, a: number, b: number): number {
  return Math.hypot(data[a] - data[b], data[a + 1] - data[b + 1], data[a + 2] - data[b + 2]);
}

function surfaceArea(soup: Float32Array): number {
  let area = 0;
  for (let i = 0; i < soup.length; i += 3 * STRIDE) {
    const [a, b, c] = [i, i + STRIDE, i + 2 * STRIDE];
    const ux = soup[b] - soup[a], uy = soup[b + 1] - soup[a + 1], uz = soup[b + 2] - soup[a + 2];
    const vx = soup[c] - soup[a], vy = soup[c + 1] - soup[a + 1], vz = soup[c + 2] - soup[a + 2];
    area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return area;
}

/**
 * Splits every edge longer than `limit` at its middle. Whether an edge is split depends only on the
 * edge, so both triangles at it agree and no crack opens.
 */
function splitLongEdges(soup: Float32Array, limit: number): Float32Array | null {
  let splits = 0;
  for (let i = 0; i < soup.length; i += 3 * STRIDE) {
    for (let k = 0; k < 3; k += 1) if (edgeLength(soup, i + k * STRIDE, i + ((k + 1) % 3) * STRIDE) > limit) splits += 1;
  }
  if (splits === 0) return null;
  const out = new Float32Array(soup.length + splits * 3 * STRIDE);
  let cursor = 0;
  const corner = (a: number, b = a) => {
    for (let k = 0; k < STRIDE; k += 1) out[cursor + k] = (soup[a + k] + soup[b + k]) / 2;
    cursor += STRIDE;
  };
  for (let i = 0; i < soup.length; i += 3 * STRIDE) {
    const v = [i, i + STRIDE, i + 2 * STRIDE];
    const long = [0, 1, 2].map(k => edgeLength(soup, v[k], v[(k + 1) % 3]) > limit);
    const count = long.filter(Boolean).length;
    if (count === 0) { corner(v[0]); corner(v[1]); corner(v[2]); continue; }
    if (count === 3) {
      corner(v[0]); corner(v[0], v[1]); corner(v[2], v[0]);
      corner(v[0], v[1]); corner(v[1]); corner(v[1], v[2]);
      corner(v[2], v[0]); corner(v[1], v[2]); corner(v[2]);
      corner(v[0], v[1]); corner(v[1], v[2]); corner(v[2], v[0]);
      continue;
    }
    // Turn the triangle so that the one split (or the one unsplit) edge is a-b.
    const first = count === 1 ? long.indexOf(true) : long.indexOf(false);
    const [a, b, c] = [v[first], v[(first + 1) % 3], v[(first + 2) % 3]];
    if (count === 1) {
      corner(a); corner(a, b); corner(c);
      corner(a, b); corner(b); corner(c);
    } else {
      corner(a); corner(b); corner(b, c);
      corner(a); corner(b, c); corner(c, a);
      corner(c, a); corner(b, c); corner(c);
    }
  }
  return out;
}

/** One id per distinct position, so faces that meet there share a push direction. */
function weldPositions(soup: Float32Array, maxRadius: number): { ids: Uint32Array; count: number } {
  const ids = new Uint32Array(soup.length / STRIDE);
  const seen = new Map<number, number>();
  const scale = 65_000 / Math.max(maxRadius, 1e-9);
  for (let vertex = 0; vertex < ids.length; vertex += 1) {
    const i = vertex * STRIDE;
    const key = (Math.round(soup[i] * scale) + 65_536) + (Math.round(soup[i + 1] * scale) + 65_536) * 131_072
      + (Math.round(soup[i + 2] * scale) + 65_536) * 131_072 * 131_072;
    let id = seen.get(key);
    if (id === undefined) { id = seen.size; seen.set(key, id); }
    ids[vertex] = id;
  }
  return { ids, count: seen.size };
}

function smoothDirections(soup: Float32Array, ids: Uint32Array, count: number): Float32Array {
  let directions = new Float32Array(count * 3);
  for (let vertex = 0; vertex < ids.length; vertex += 1) {
    for (let k = 0; k < 3; k += 1) directions[ids[vertex] * 3 + k] += soup[vertex * STRIDE + 3 + k];
  }
  const normalize = (values: Float32Array) => {
    for (let i = 0; i < values.length; i += 3) {
      const length = Math.hypot(values[i], values[i + 1], values[i + 2]);
      if (length > 1e-6) { values[i] /= length; values[i + 1] /= length; values[i + 2] /= length; }
    }
  };
  normalize(directions);
  for (let pass = 0; pass < DIRECTION_SMOOTHING_PASSES; pass += 1) {
    const next = directions.slice();
    for (let vertex = 0; vertex < ids.length; vertex += 3) {
      const [a, b, c] = [ids[vertex] * 3, ids[vertex + 1] * 3, ids[vertex + 2] * 3];
      for (let k = 0; k < 3; k += 1) {
        const sum = directions[a + k] + directions[b + k] + directions[c + k];
        next[a + k] += sum; next[b + k] += sum; next[c + k] += sum;
      }
    }
    normalize(next);
    directions = next;
  }
  return directions;
}

/** Deterministic 0..1 number, so a project breaks into the same pieces every time. */
function random(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function writePieces(soup: Float32Array, morph: Float32Array, pieces: number): void {
  const triangles = soup.length / (3 * STRIDE);
  const center = (triangle: number, axis: number) => {
    const i = triangle * 3 * STRIDE + axis;
    return (soup[i] + soup[i + STRIDE] + soup[i + 2 * STRIDE]) / 3;
  };
  const count = Math.min(pieces, triangles);
  const seeds = Array.from({ length: count }, (_, piece) => {
    const triangle = Math.min(triangles - 1, Math.floor((piece + random(piece)) / count * triangles));
    return [center(triangle, 0), center(triangle, 1), center(triangle, 2)];
  });
  const owner = new Uint16Array(triangles);
  const sums = new Float64Array(count * 4);
  for (let triangle = 0; triangle < triangles; triangle += 1) {
    const x = center(triangle, 0), y = center(triangle, 1), z = center(triangle, 2);
    let best = 0, distance = Infinity;
    for (let piece = 0; piece < count; piece += 1) {
      const dx = seeds[piece][0] - x, dy = seeds[piece][1] - y, dz = seeds[piece][2] - z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < distance) { distance = d; best = piece; }
    }
    owner[triangle] = best;
    sums[best * 4] += x; sums[best * 4 + 1] += y; sums[best * 4 + 2] += z; sums[best * 4 + 3] += 1;
  }
  for (let vertex = 0; vertex < triangles * 3; vertex += 1) {
    const piece = owner[Math.floor(vertex / 3)], i = vertex * MORPH_STRIDE, n = Math.max(1, sums[piece * 4 + 3]);
    morph[i + 3] = random(piece + 0.5);
    morph[i + 4] = sums[piece * 4] / n; morph[i + 5] = sums[piece * 4 + 1] / n; morph[i + 6] = sums[piece * 4 + 2] / n;
    morph[i + 7] = random(piece + 77.25);
  }
}

/** Null when the mesh is empty or has too many triangles to morph. */
export function buildMorphGeometry(vertices: Float32Array, indices: Uint32Array, detail: number, pieces: number): MorphGeometryData | null {
  const triangles = Math.floor(indices.length / 3);
  if (triangles === 0 || triangles > MAX_MORPH_TRIANGLES) return null;
  let soup: Float32Array = new Float32Array(triangles * 3 * STRIDE);
  for (let i = 0; i < triangles * 3; i += 1) soup.set(vertices.subarray(indices[i] * STRIDE, (indices[i] + 1) * STRIDE), i * STRIDE);

  const budget = TRIANGLE_BUDGETS[Math.min(TRIANGLE_BUDGETS.length, Math.max(1, Math.round(detail))) - 1];
  const limit = Math.sqrt(surfaceArea(soup) / budget) * 2;
  for (let pass = 0; pass < 16 && limit > 0 && soup.length / (3 * STRIDE) < budget; pass += 1) {
    const next = splitLongEdges(soup, limit);
    if (!next) break;
    soup = next;
  }

  const vertexCount = soup.length / STRIDE;
  let maxRadius = 0, radiusSum = 0;
  for (let i = 0; i < soup.length; i += STRIDE) {
    const radius = Math.hypot(soup[i], soup[i + 1], soup[i + 2]);
    maxRadius = Math.max(maxRadius, radius);
    radiusSum += radius;
  }
  const { ids, count } = weldPositions(soup, maxRadius);
  const directions = smoothDirections(soup, ids, count);
  const morph = new Float32Array(vertexCount * MORPH_STRIDE);
  for (let vertex = 0; vertex < vertexCount; vertex += 1) morph.set(directions.subarray(ids[vertex] * 3, ids[vertex] * 3 + 3), vertex * MORPH_STRIDE);
  writePieces(soup, morph, pieces);

  const edgeIndices = new Uint32Array(vertexCount * 2);
  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    edgeIndices[vertex * 2] = vertex;
    edgeIndices[vertex * 2 + 1] = vertex % 3 === 2 ? vertex - 2 : vertex + 1;
  }
  return { vertices: soup, morph, edgeIndices, vertexCount, meanRadius: radiusSum / vertexCount, maxRadius };
}
