import { writeFile } from 'node:fs/promises'
import { ensureTestMedia } from './testMediaStore'

/**
 * A hand-written glTF 2.0 binary (GLB) box with one flat material, generated at
 * test time into the test media cache (no binary media in the repository). The
 * material is unlit-looking: base colour and emissive carry the same colour, so
 * the box reads as that colour in the preview whatever the scene lighting is,
 * and a pixel probe can tell the model apart from solids of other colours.
 */
export interface GlbBoxOptions {
  /** sRGB colour 0-255 per channel. */
  color: [number, number, number]
  /** Edge lengths in model units (x, y, z). */
  size?: [number, number, number]
}

export interface GlbBoxModel { path: string; color: [number, number, number]; size: [number, number, number] }

const GLB_VERSION = 'v1'

export async function glbBoxModel({ color, size = [1, 1, 1] }: GlbBoxOptions): Promise<GlbBoxModel> {
  const hex = color.map(value => value.toString(16).padStart(2, '0')).join('')
  const key = `glb-models/box-${hex}-${size.join('x')}-${GLB_VERSION}.glb`
  const media = await ensureTestMedia(key, async target => { await writeFile(target, buildBoxGlb(color, size)) })
  return { path: media.path, color, size }
}

function srgbToLinear(value: number): number {
  const c = value / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

export function buildBoxGlb(color: [number, number, number], size: [number, number, number]): Buffer {
  const [hx, hy, hz] = size.map(value => value / 2)
  // Six faces, four vertices each (own normals per face), two triangles per face.
  const faces: Array<{ normal: [number, number, number]; corners: Array<[number, number, number]> }> = [
    { normal: [1, 0, 0], corners: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
    { normal: [-1, 0, 0], corners: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
    { normal: [0, 1, 0], corners: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
    { normal: [0, -1, 0], corners: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
    { normal: [0, 0, 1], corners: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    { normal: [0, 0, -1], corners: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
  ]
  const positions = new Float32Array(24 * 3)
  const normals = new Float32Array(24 * 3)
  const indices = new Uint16Array(36)
  faces.forEach((face, faceIndex) => {
    face.corners.forEach((corner, cornerIndex) => {
      positions.set(corner, (faceIndex * 4 + cornerIndex) * 3)
      normals.set(face.normal, (faceIndex * 4 + cornerIndex) * 3)
    })
    const base = faceIndex * 4
    indices.set([base, base + 1, base + 2, base, base + 2, base + 3], faceIndex * 6)
  })
  const positionBytes = Buffer.from(positions.buffer)
  const normalBytes = Buffer.from(normals.buffer)
  const indexBytes = Buffer.from(indices.buffer)
  const bin = Buffer.concat([positionBytes, normalBytes, indexBytes, Buffer.alloc((4 - (indexBytes.length % 4)) % 4)])
  const linear = color.map(srgbToLinear)
  const json = {
    asset: { version: '2.0', generator: 'masterselects-playwright glbBoxModel' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'Box' }],
    meshes: [{ name: 'Box', primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    materials: [{
      name: 'Flat',
      pbrMetallicRoughness: { baseColorFactor: [...linear, 1], metallicFactor: 0, roughnessFactor: 1 },
      emissiveFactor: linear,
    }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positionBytes.length, target: 34962 },
      { buffer: 0, byteOffset: positionBytes.length, byteLength: normalBytes.length, target: 34962 },
      { buffer: 0, byteOffset: positionBytes.length + normalBytes.length, byteLength: indexBytes.length, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: [-hx, -hy, -hz], max: [hx, hy, hz] },
      { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR' },
    ],
  }
  let jsonBytes = Buffer.from(JSON.stringify(json), 'utf8')
  jsonBytes = Buffer.concat([jsonBytes, Buffer.alloc((4 - (jsonBytes.length % 4)) % 4, 0x20)])
  const header = Buffer.alloc(12)
  const total = 12 + 8 + jsonBytes.length + 8 + bin.length
  header.writeUInt32LE(0x46546c67, 0)
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(total, 8)
  const chunk = (bytes: Buffer, type: number) => {
    const head = Buffer.alloc(8)
    head.writeUInt32LE(bytes.length, 0)
    head.writeUInt32LE(type, 4)
    return Buffer.concat([head, bytes])
  }
  return Buffer.concat([header, chunk(jsonBytes, 0x4e4f534a), chunk(bin, 0x004e4942)])
}
