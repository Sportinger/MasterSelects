import { operatorCardLabel } from '../operators/operatorTaxonomy';
import { projectOperatorPort } from '../operators/operatorPortProjection';
export { projectOperatorPort } from '../operators/operatorPortProjection';
import type { Effect } from '../../types/effects';
import type { TimelineClip } from '../../types/timeline';
import type { NodeGraph } from '../../types/nodeGraph';
import { addableEffectOperators, effectOperatorGraph, isImageGraphEffectType } from '../operators/effectGraphOwner';
import { operatorAdaptiveVariants } from '../operators/operatorAdaptiveVariants';
import { prepareImageEffect } from '../operators/imageEffectRuntimePlan';
import { getEffectOperator } from '../operators/operatorRegistry';
import { effectRateTravelParams, getEffect } from '../../effects';
import { operatorEnabled } from '../operators/effectGraph';
import { mathNodeSymbol } from './mathNodeSymbol';
import { compositionGroupInterface } from '../operators/operatorComposition';
import { operatorGroupBypassRoutes, operatorGroupRenderer } from '../operators/operatorGroupBypass';
import { effectPortLabels, effectPresentationPlan } from '../operators/effectPresentationPlans';
import { msg } from '../../i18n';

export const effectGraphId = (clipId: string, effectId: string) => `clip-graph:${clipId}:effect:${effectId}`;

export function buildEffectOperatorGraph(clip: TimelineClip, effect: Effect): NodeGraph {
  let graph;
  try { graph = isImageGraphEffectType(effect.type) ? prepareImageEffect(effect).graph : effectOperatorGraph(effect); }
  catch (error) {
    return { id: effectGraphId(clip.id, effect.id), owner: { kind: 'clip', id: clip.id, name: clip.name }, nodes: [{
      id: 'invalid', kind: 'output', runtime: 'builtin', label: msg('Invalid saved graph'), description: String(error),
      inputs: [], outputs: [], layout: { x: 0, y: 0 },
    }], edges: [] };
  }
  const supported = addableEffectOperators(effect.type);
  const parameters = getEffect(effect.type)?.params as Record<string, { label?: string }> | undefined;
  // The runtime-only distance a keyframed rate has travelled (EffectParam.integratedAs) is named after its rate ("Speed Travel").
  const travelLabels = Object.fromEntries(effectRateTravelParams(effect.type).map(([rate, travel]) => [travel, { label: `${parameters?.[rate]?.label ?? rate} Travel` }]));
  const plan = effectPresentationPlan(effect.type);
  // A saved smoke-recipe Acuarela shares the effect id but not the watercolour's node meanings.
  const portLabels = plan?.portLabelsApply && !plan.portLabelsApply(graph) ? undefined : effectPortLabels(effect.type), inputLabels = plan?.inputLabels;
  // A clamp that limits a bound parameter to its render range carries that parameter ("Amount"),
  // so the folder ports it feeds are not called "Clamp: Value".
  const boundParameters = new Map(graph.nodes.filter(n => n.operator.startsWith('values.') && typeof n.bindings.value === 'string')
    .map(n => [n.id, parameters?.[n.bindings.value as string]?.label]));
  const clampedParameters = new Map(graph.edges.filter(e => e.input === 'value' && boundParameters.get(e.from)
    && graph.nodes.find(n => n.id === e.to)?.operator.startsWith('math.clamp.')).map(e => [e.to, boundParameters.get(e.from)!]));
  return {
    id: effectGraphId(clip.id, effect.id), owner: { kind: 'clip', id: clip.id, name: clip.name }, domain: 'clip', issue: graph.incomplete,
    nodes: graph.nodes.map(node => {
      const operator = getEffectOperator(node.operator)!;
      const projectPort = (p: (typeof operator.inputs)[number], direction: 'input' | 'output') => {
        const projected = projectOperatorPort(p, direction);
        const channel = graph.domain === 'image' && operator.variant === 'vec4'
          && (operator.family === 'vector.split' || operator.family === 'vector.combine')
          ? ({ x: 'R', y: 'G', z: 'B', w: 'A' } as Record<string, string>)[p.id] : undefined;
        return channel ? { ...projected, label: channel } : projected;
      };
      // A value node driven by an effect parameter is titled by that parameter ("Radius"), not "Value".
      const parameter = operator.id.startsWith('values.') && typeof node.bindings.value === 'string' ? parameters?.[node.bindings.value] ?? travelLabels[node.bindings.value] : undefined;
      const valueTitle = operator.id.startsWith('values.') ? node.valueControl?.label ?? node.exposed?.label ?? parameter?.label : undefined;
      return { id: node.id, operatorId: operator.id, label: valueTitle ?? operator.label, description: operator.description,
        connectionVariants: operatorAdaptiveVariants(operator, supported),
        kind: ['media.source', 'image.frame', 'audio.input', 'splat.source'].includes(operator.id) ? 'source' : ['scene.output', 'render.voxel', 'render.pixel-particles', 'image.output', 'audio.output', 'scene.render'].includes(operator.id) ? 'output' : 'effect',
        runtime: operator.runtime, inputs: operator.inputs.map(p => {
          const named = inputLabels?.[`${node.id}:${p.id}`], projected = projectPort(p, 'input');
          return named ? { ...projected, label: named } : projected;
        }), outputs: operator.outputs.map(p => {
          // A presentation plan may name what an output carries ("Sigma"); folder ports show it.
          const projected = projectPort(p, 'output');
          const carried = portLabels?.[`${node.id}:${p.id}`] ?? (operator.outputs.length === 1 || p.id === 'value' ? portLabels?.[node.id] ?? clampedParameters.get(node.id) : undefined);
          return carried ? { ...projected, label: carried, metadata: { ...projected.metadata, carriedLabel: true } } : projected;
        }),
        params: { targetClipId: clip.id, operatorOwnerType: effect.type, enabled: operatorEnabled(node, effect.params), bypassable: graph.domain === 'voxel' || graph.domain === 'scene' || !!operator.bypass,
          ...(operator.id.startsWith('values.') ? { valueLabel: valueTitle ?? (typeof node.bindings.value === 'string' ? node.bindings.value : node.id)
            .replace(/([a-z])([A-Z])/g, '$1 $2').replace(/-/g, ' ') } : {}),
          mathSymbol: mathNodeSymbol(operator.id) ?? '',
          categoryLabel: operatorCardLabel(operator) },
        layout: graph.layout[node.id] ?? { x: 0, y: 0 }, domain: 'clip',
        binding: { kind: 'effect-operator', effectId: effect.id, nodeId: node.id, operator: operator.id },
      };
    }),
    edges: graph.edges.map(edge => ({ id: edge.id, fromNodeId: edge.from, fromPortId: edge.output, toNodeId: edge.to, toPortId: edge.input,
      type: projectOperatorPort(getEffectOperator(graph.nodes.find(n => n.id === edge.from)!.operator)!.outputs.find(p => p.id === edge.output)!, 'output').type })),
    groups: graph.groups?.map(g => {
      const target = operatorGroupRenderer(graph, g.id);
      return { ...g, composition: compositionGroupInterface(graph, g), collapsed: false, proxyId: `group-${g.id}`,
        ...(operatorGroupBypassRoutes(graph, g) ? { bypassNodeId: `group-${g.id}`, bypassed: g.bypassed === true } : {}),
        ...(target ? { bypassNodeId: target.id, bypassed: !operatorEnabled(target, effect.params) } : {}) };
    }),
  };
}
