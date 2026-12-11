import { createEarlierEdgeDetectGraph } from './edgeDetectEffectGraph';
import { extractImageComposition } from './extractImageComposition';
import { msg } from '../../i18n';

/** The eight-tap Sobel edge recipe (the earlier Edge Detect), exposing its unclamped scalar magnitude. */
export function edgeTimeFieldComposition() {
  const graph = createEarlierEdgeDetectGraph();
  const downstream = new Set(['frame', 'uv', 'resolution', 'strength', 'invert', 'scaled', 'clamped',
    'inverse', 'selected', 'rgba', 'image', 'output']);
  const definition = extractImageComposition(graph, {
    id: 'field.sobel', label: msg('Edge Strength'),
    description: msg('Eight-tap Sobel luminance magnitude. Image, UV and resolution are explicit; normalize the magnitude before using it as a time field.'),
    members: graph.nodes.filter(node => !downstream.has(node.id) && !node.operator.startsWith('values.')).map(node => node.id),
    consumers: [msg('Image graphs'), msg('Slit Scan')],
    inputLabels: { 'frame-image': msg('Image'), 'uv-uv': msg('UV'), 'resolution-value': msg('Resolution') },
    outputLabels: { 'magnitude-value': msg('Edge strength') },
  });
  const names: Record<string, string> = { 'frame-image': 'image', 'uv-uv': 'uv', 'resolution-value': 'resolution', 'magnitude-value': 'value' };
  definition.inputs = definition.inputs.map(port => ({ ...port, id: names[port.id] ?? port.id }));
  definition.outputs = definition.outputs.map(port => ({ ...port, id: names[port.id] ?? port.id }));
  definition.composition!.inputs = Object.fromEntries(Object.entries(definition.composition!.inputs).map(([id, endpoints]) => [names[id] ?? id, endpoints]));
  definition.composition!.outputs = Object.fromEntries(Object.entries(definition.composition!.outputs).map(([id, endpoint]) => [names[id] ?? id, endpoint]));
  return definition;
}
