import type { EffectParam } from '../../types';
import { MAX_HYBRID_TEMPORAL_SAMPLES } from '../sourceTemporalLimits';
import { msg } from '../../../i18n';

/** Numeric query, age and optional motion fields; band vertices and clock table. */
export function slitScanGeometryBytes(params: Record<string, unknown>, width: number, height: number): number {
  if (params.geometryMode === 'space-time') return 65536 * 32;
  const seamBytes = Number(params.seamSmoothing) > 0 ? width * height * 20 : 0;
  if (!['time-surface', 'motion-band', 'motion-surface'].includes(String(params.geometryMode))) return seamBytes;
  const band = ['motion-band', 'motion-surface'].includes(String(params.geometryMode));
  const fields = 2 + Number(band || Number(params.geometryFlowDepth ?? 0) !== 0);
  const columns = slitScanMeshColumns(params.geometryQuality);
  const rows = Math.max(1, Math.min(Math.max(288, Math.min(512, columns)), Math.round(columns * height / width)));
  let mipBytes = 0;
  for (let w = width, h = height; ; w = Math.max(1, w >> 1), h = Math.max(1, h >> 1)) {
    mipBytes += w * h * 4;
    if (w <= 1 && h <= 1) break;
  }
  return seamBytes + width * height * 16 * fields + mipBytes + 8193 * 4 + (MAX_HYBRID_TEMPORAL_SAMPLES + 1) * 16
    + (band ? (columns + 1) * (rows + 1) * 16 + 8192 * 16 : 0);
}

export function slitScanMeshColumns(quality: unknown): number {
  switch (quality) {
    case 'preview': return 128;
    case '512': return 512;
    case '1024': return 1024;
    case '2048': return 2048;
    default: return 256;
  }
}

/** Adaptive source history alone does not reduce trajectory/mesh work. */
export function slitScanGeometryGrid(params: Record<string, unknown>, width: number, height: number,
  interactive: boolean, exporting = false) {
  const requested = slitScanMeshColumns(params.geometryQuality);
  const adaptive = params.temporalPreview === 'adaptive' && interactive && !exporting;
  const columns = adaptive ? Math.min(128, requested) : requested;
  const rows = Math.max(1, Math.min(Math.max(288, Math.min(512, columns)), Math.round(columns * height / Math.max(1, width))));
  return { columns, rows, adaptive };
}

export const slitScanGeometryParams: Record<string, EffectParam> = {
  geometryMode: { type: 'select', label: msg('Representation'), default: '2d', group: msg('3D geometry'), options: [
    { value: '2d', label: msg('2D image') }, { value: 'time-surface', label: msg('Reference time surface') },
    { value: 'motion-band', label: msg('Free motion band') },
    { value: 'motion-surface', label: msg('Motion-deformed surface') },
    { value: 'space-time', label: msg('Space-time slice (observed depth)') },
  ] },
  geometryProjection: { type: 'select', label: msg('Reference projection'), default: 'perspective', group: msg('3D geometry'), options: [
    { value: 'perspective', label: msg('Perspective') }, { value: 'orthographic', label: msg('Orthographic') },
  ] },
  geometryTimeBasis: { type: 'select', label: msg('Depth time source'), default: 'query', group: msg('3D geometry'), options: [
    { value: 'query', label: msg('Continuous requested time') },
    { value: 'samples', label: msg('Sampled source frames') },
  ] },
  geometryQuality: { type: 'select', label: msg('Mesh quality'), default: 'high', group: msg('3D geometry'), options: [
    { value: 'preview', label: msg('128 columns') }, { value: 'high', label: msg('256 columns') },
    { value: '512', label: msg('512 columns') }, { value: '1024', label: msg('1024 columns') },
    { value: '2048', label: msg('2048 columns') },
  ] },
  geometryTimeDepth: { type: 'number', label: msg('Time depth / sec'), default: .25, min: -5, max: 5, step: .01, group: msg('3D geometry'), animatable: true },
  geometryMotionAmount: { type: 'number', label: msg('Motion deformation'), default: 1, min: 0, max: 2, step: .01, group: msg('3D geometry'), animatable: true },
  geometryMotionGaps: { type: 'select', label: msg('Untracked regions'), default: 'hold', group: msg('3D geometry'), options: [
    { value: 'hold', label: msg('Keep time surface') }, { value: 'cut', label: msg('Leave gaps') },
  ] },
  geometryFlowDepth: { type: 'number', label: msg('Flow depth'), default: 0, min: -2, max: 2, step: .01, group: msg('3D geometry'), animatable: true },
  geometrySmoothing: { type: 'number', label: msg('Geometry smoothing'), default: 0, min: 0, max: 4, step: 1, group: msg('3D geometry'), animatable: true },
};
