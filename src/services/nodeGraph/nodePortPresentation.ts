import type { NodeGraphPortMetadata } from '../../types/nodeGraph';
import type { NodePortContract } from '../../types/nodePortContract';
import { OPERATOR_SIGNAL_CONTRACTS, signalFormatLabel } from '../operators/portContracts';
import type { OperatorSignal } from '../../types/operatorGraph';
import { msg, t } from '../../i18n';
import { nodeText } from './nodeText';

const title = (value: string) => value.replace(/[-_:]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const COLORS: Record<string, string> = {
  image: '#78bded', texture: '#78bded', clip: '#e6a95c', depth: '#a9a9f8', geometry: '#e1ac72', mesh: '#e1ac72', landmarks: '#e5a0c8',
  material: '#cfa4eb', uv: '#74d4c4', anchors: '#e5a0c8', surface: '#e69687', force: '#b1d383', drag: '#b1d383',
  curves: '#eece78', curve: '#eece78', scene: '#a8bedc', audio: '#b1d383', number: '#c9ccd2', scalar: '#c9ccd2',
};
const GENERIC_FORMATS: Record<string, string[]> = {
  texture: [msg('2D image / color texture')], clip: [msg('Video readable at any moment (original source video)')], geometry: [msg('Geometry supplied by the connected clip or node')], mesh: [msg('Vertices + triangle indices')],
  audio: [msg('Decoded audio signal')], 'point-cloud': [msg('Spatial point data')], table: [msg('Structured rows / analysis values')],
  vector: [msg('Vector components')], curve: [msg('Ordered curve points')], mask: [msg('Mask coverage')], text: [msg('Text content')],
  metadata: [msg('Structured metadata')], event: [msg('Event signal')], time: [msg('Timeline time')], scene: [msg('Scene contribution')],
  timeline: [msg('Timeline contribution')], 'render-target': [msg('Rendered output')], binary: [msg('Binary payload')],
  number: [msg('Scalar number')], boolean: [msg('True / false')], string: [msg('String value')], document: [msg('Document content')],
};
const FLOCK_FORMATS: Record<string, string> = {
  spawn: msg('Particle spawning configuration'), behavior: msg('Particle behavior / force configuration'), obstacle: msg('Obstacle configuration'),
  boundary: msg('Simulation boundary'), path: msg('Guidance path'), particles: msg('Flock particle state'), curves: msg('Flock links / trails'),
  selection: msg('Particle selection'), scalar: msg('Scalar value'), palette: msg('Color palette'), scene: msg('Flock render contribution'),
};

/** One presentation source for canvas ports, tooltips, inspectors and the catalog. */
export function describeNodePort(port: { type: string; metadata?: NodeGraphPortMetadata }): NodePortContract & { color: string; formatLabels: string[] } {
  const semantic = port.metadata?.semanticKind, operatorType = semantic?.startsWith('operator:') ? semantic.slice(9) as OperatorSignal : undefined;
  const flockType = semantic?.startsWith('flock:') ? semantic.slice(6) : undefined;
  const known = operatorType && OPERATOR_SIGNAL_CONTRACTS[operatorType];
  const kind = operatorType ?? flockType ?? port.type;
  const fallback: NodePortContract = {
    typeLabel: title(flockType ?? port.type),
    description: flockType ? msg('Flock signal. Connect to the same Flock signal type.') : port.type === 'clip'
      ? msg('Time-addressable video. Unlike a texture, which is only the current frame, time effects such as Slit Scan read other moments of it.')
      : msg('Intermediate graph signal. The owning node validates supported data and connections.'),
    formats: flockType ? [FLOCK_FORMATS[flockType] ?? title(flockType)] : GENERIC_FORMATS[port.type] ?? [title(port.type)],
  };
  const contract = port.metadata?.contract ?? (known || fallback);
  return { ...contract, color: COLORS[kind] ?? '#afbdd0', formatLabels: contract.formats.map(signalFormatLabel) };
}

export function describePortText(port: { label: string; type: string; direction: 'input' | 'output'; metadata?: NodeGraphPortMetadata }): string {
  const info = describeNodePort(port), input = port.direction === 'input';
  const label = nodeText(port.label), type = t(info.typeLabel), formats = info.formatLabels.map(format => t(format)).join('; ');
  const required = !!port.metadata?.required, repeated = !!port.metadata?.repeated;
  return [
    input ? t('Input: {label} · {type}', { label, type }) : t('Output: {label} · {type}', { label, type }),
    input ? t('Accepts: {formats}', { formats }) : t('Produces: {formats}', { formats }),
    t(info.description), ...(info.constraints ?? []).map(constraint => t(constraint)),
    !input ? t('Can feed multiple compatible inputs.')
      : required ? repeated ? t('Required input · multiple connections') : t('Required input · one connection')
        : repeated ? t('Optional input · multiple connections') : t('Optional input · one connection'),
  ].join('\n');
}
