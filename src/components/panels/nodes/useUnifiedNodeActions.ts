import { createColorNodeActions } from '../../../services/nodeGraph/colorNodeActions';
import { readTimelineRuntimeState } from '../../../services/timeline/timelineRuntimeCoordinator';
import { useState } from 'react';
import type { NodeGraph, NodeGraphConnectionRequest, NodeGraphLayout, NodeGraphNode } from '../../../types/nodeGraph';
import type { TimelineClip } from '../../../types/timeline';
import { useTimelineStore } from '../../../stores/timeline';
import { clipWorkspaceBatch } from './unified/useClipDomainAdapter';
import { createClipNodeGraphState } from '../../../services/nodeGraph';
import { setWorkspaceClipGroupsCollapsed } from './unified/clipGroupFolding';
import { createEffectGraphActions, editEffectGraph, editCompositionInput } from '../../../services/operators/effectGraphEditing';
import { findClipOperatorEffect, resolveClipOperatorOwner } from '../../../services/operators/clipOperatorGraphOwner';
import { createSceneGraphActions, editSceneGraph } from '../../../services/operators/sceneGraphEditing';
import { groupOperators } from '../../../services/operators/operatorGroups';
import { connectSourceArtifact } from '../../../services/operators/sourceArtifactConnections';
import type { FlockGraphActions } from './flock/useFlockGraphActions';
import { changeKeyframeNode, connectKeyframeNode, disconnectKeyframeNode, removeKeyframeNode } from '../../../services/nodeGraph/keyframeNodeActions';
import { keyframeEdgeId } from '../../../services/nodeGraph/keyframeNodeProjection';
import { connectControlNodes, deleteControlNode, disconnectControlEdge, moveControlNode, setParameterSourceBinding } from '../../../services/parameterSources/parameterSourceActions';
import type { AnimatableProperty } from '../../../types/animationProperties';
import { toggleEffectGroupEnabled } from '../../../services/operators/effectGroupBypassEditing';
import { chainCutEffect, detachChainEffect } from '../../../services/nodeGraph/clipEffectChain';
import { t as translate } from '../../../i18n';

/** Clip stages whose image links the projection rebuilds from the clip itself. */
const BUILT_IN_CHAIN = new Set(['clip-source', 'clip-text', 'clip-transform', 'clip-mask-stack', 'clip-color-correction', 'clip-output']);

function detachEffect(clipId: string, effectId: string) {
  const state = readTimelineRuntimeState(useTimelineStore), current = state.clips.find(candidate => candidate.id === clipId);
  if (!current || state.isExporting || state.tracks.find(track => track.id === current.trackId)?.locked) throw new Error(translate('The clip is locked or exporting.'));
  clipWorkspaceBatch('Free effect group', () => {
    state.updateClip(clipId, { effects: detachChainEffect(current, effectId).effects }); state.invalidateCache();
  });
}

interface BaseActions {
  moveNode: (id: string, layout: NodeGraphLayout) => void;
  connectPorts: (c: NodeGraphConnectionRequest) => void;
  disconnectEdge: (id: string) => void;
  deleteNode: (id: string) => void;
  toggleBypass: (id: string) => void;
}
export function useUnifiedNodeActions(clip: TimelineClip | undefined, graph: NodeGraph | undefined, base: BaseActions | null, flock: FlockGraphActions) {
  const [message, setMessage] = useState('');
  const safely = (action: () => void) => { try { action(); setMessage(''); } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); } };
  const localId = (node: NodeGraphNode) => node.binding && 'nodeId' in node.binding ? node.binding.nodeId : node.id;
  const bindingActions = (node: NodeGraphNode): BaseActions | null => {
    if (!clip) return null;
    const binding = node.binding;
    if (binding?.kind === 'parameter-source') return {
      moveNode: (id, layout) => moveControlNode(clip.id, id, layout),
      deleteNode: id => deleteControlNode(clip.id, id),
      disconnectEdge: id => disconnectControlEdge(clip.id, id),
      connectPorts: c => connectControlNodes(clip.id, { nodeId: c.fromNodeId, portId: c.fromPortId }, { nodeId: c.toNodeId, portId: c.toPortId }),
      toggleBypass: () => {},
    };
    if (binding?.kind === 'clip-text') return {
      moveNode: (_id, layout) => {
        const state = readTimelineRuntimeState(useTimelineStore), current = state.clips.find(candidate => candidate.id === clip.id);
        if (!current || state.isExporting || state.tracks.find(track => track.id === current.trackId)?.locked) throw new Error(translate('The clip is locked or exporting.'));
        const model = current.nodeGraph ?? createClipNodeGraphState(current), group = model.groups?.text;
        state.updateClip(clip.id, { nodeGraph: { ...model, groups: { ...model.groups, text: { ...group,
          nodeLayouts: { ...group?.nodeLayouts, [binding.stage]: layout } } } } });
      },
      deleteNode: () => { throw new Error(translate('This node belongs to the text renderer. Edit its settings in the inspector.')); },
      connectPorts: () => { throw new Error(translate('Text processing links follow the shared text renderer.')); },
      disconnectEdge: () => { throw new Error(translate('Text processing links follow the shared text renderer.')); },
      toggleBypass: () => {},
    };
    if (binding?.kind === 'clip-stabilization') return {
      moveNode: (_id, layout) => {
        const state = readTimelineRuntimeState(useTimelineStore), current = state.clips.find(candidate => candidate.id === clip.id);
        if (!current || state.isExporting || state.tracks.find(track => track.id === current.trackId)?.locked) throw new Error(translate('The clip is locked or exporting.'));
        const model = current.nodeGraph ?? createClipNodeGraphState(current);
        state.updateClip(clip.id, { nodeGraph: { ...model, stabilization: { ...model.stabilization,
          layouts: { ...model.stabilization?.layouts, [binding.stage]: layout } } } });
      },
      deleteNode: () => { throw new Error(translate('This node represents saved stabilization. Edit or bypass it in the inspector.')); },
      connectPorts: () => {}, disconnectEdge: () => {}, toggleBypass: () => {
        const state = readTimelineRuntimeState(useTimelineStore), current = state.clips.find(candidate => candidate.id === clip.id);
        if (!current || state.isExporting || state.tracks.find(track => track.id === current.trackId)?.locked) throw new Error(translate('The clip is locked or exporting.'));
        state.updateClip(clip.id, { videoInspectorSections: { ...current.videoInspectorSections,
          stabilization: current.videoInspectorSections?.stabilization === false } });
      },
    };
    if (binding?.kind === 'keyframe-node') return {
      moveNode: (id, layout) => changeKeyframeNode(clip.id, id, { layout }),
      deleteNode: id => removeKeyframeNode(clip.id, id),
      connectPorts: () => {}, disconnectEdge: () => {}, toggleBypass: () => {},
    };
    if (binding?.kind === 'scene-operator') return createSceneGraphActions(clip.id);
    if (binding?.kind === 'scene-node') return {
      moveNode: (id, layout) => {
        const state = readTimelineRuntimeState(useTimelineStore), current = state.clips.find(c => c.id === clip.id)!;
        if (state.isExporting || state.tracks.find(t => t.id === current.trackId)?.locked) throw new Error(translate('The clip is locked or exporting.'));
        const model = current.nodeGraph ?? createClipNodeGraphState(current), group = model.groups?.scene3d;
        clipWorkspaceBatch('Move scene node', () => {
          state.updateClip(clip.id, { nodeGraph: { ...model, groups: { ...model.groups, scene3d: { ...group, nodeLayouts: { ...group?.nodeLayouts, [id]: layout } } } } });
        });
      },
      connectPorts: () => { throw new Error(translate('Scene links follow the clip geometry, camera and light settings.')); },
      disconnectEdge: () => { throw new Error(translate('Scene links follow the clip geometry, camera and light settings.')); },
      deleteNode: () => { throw new Error(translate('This node belongs to the clip’s 3D scene.')); }, toggleBypass: () => {},
    };
    if (binding?.kind === 'effect-operator') return createEffectGraphActions(clip.id, binding.effectId);
    if (binding?.kind === 'flock-node') return { moveNode: flock.moveNode, connectPorts: flock.connect,
      disconnectEdge: flock.disconnect, deleteNode: id => { flock.deleteNodes([id]); }, toggleBypass: flock.toggleBypass };
    if (binding?.kind === 'color-node') return createColorNodeActions(clip.id);
    return base;
  };
  const route = (id: string, action: (actions: BaseActions, node: NodeGraphNode) => void) => safely(() => {
    const node = graph?.nodes.find(n => n.id === id); if (!node) return;
    const actions = bindingActions(node); if (actions) action(actions, node);
  });
  return {
    message, clearMessage: () => setMessage(''),
    groupNodes: (ids: string[]) => safely(() => {
      if (!clip) return;
      const selected = ids.map(id => graph?.nodes.find(n => n.id === id)).filter((n): n is NodeGraphNode => !!n);
      const effects = new Set(selected.map(n => n.binding && 'effectId' in n.binding ? n.binding.effectId : undefined));
      if (!selected.length || effects.size !== 1 || selected.some(n => !['scene-operator', 'effect-operator', 'operator-group'].includes(n.binding?.kind ?? ''))) throw new Error(translate('Select nodes from one effect or scene graph.'));
      const childIds = selected.filter(n => n.binding?.kind === 'operator-group').map(n => n.binding!.kind === 'operator-group' ? n.binding!.groupId.split('/').at(-1)! : '');
      const nodeIds = selected.filter(n => n.binding?.kind !== 'operator-group').map(localId);
      const effectId = [...effects][0];
      if (effectId) editEffectGraph(clip.id, effectId, 'Group nodes', g => { groupOperators(g, nodeIds, childIds); });
      else editSceneGraph(clip.id, 'Group nodes', d => { groupOperators(d.graph, nodeIds, childIds); });
    }),
    moveNode: (id: string, position: NodeGraphLayout) => route(id, (actions, node) => {
      if (node.binding?.kind === 'operator-group' || (node.groupId && !node.id.includes('/'))) {
        const state = readTimelineRuntimeState(useTimelineStore), current = state.clips.find(c => c.id === clip!.id)!;
        if (state.isExporting || state.tracks.find(t => t.id === current.trackId)?.locked) throw new Error(translate('The clip is locked or exporting.'));
        const model = current.nodeGraph ?? createClipNodeGraphState(current);
        const id = node.binding?.kind === 'operator-group' ? node.binding.groupId : node.groupId!;
        state.updateClip(current.id, { nodeGraph: { ...model, groups: { ...model.groups, [id]: { ...model.groups?.[id], position } } } });
      } else actions.moveNode(localId(node), { x: position.x - (node.groupOffset?.x ?? 0), y: position.y - (node.groupOffset?.y ?? 0) });
    }),
    toggleBypass: (id: string) => {
      const group = graph?.groups?.find(g => g.proxyId === id || g.bypassNodeId === id);
      if (group?.parentId && group.bypassNodeId && clip) {
        const effectGroup = graph?.groups?.find(candidate => candidate.effectId && group.id.startsWith(`${candidate.id}/`));
        if (effectGroup?.effectId) {
          safely(() => toggleEffectGroupEnabled(clip.id, effectGroup.effectId!, group.id.split('/').at(-1)!));
          return;
        }
      }
      const target = group?.bypassNodeId ? (graph?.expandedNodes ?? graph?.nodes)?.find(n => n.id === group.bypassNodeId) : undefined;
      if (target?.binding?.kind === 'effect-operator' && clip) {
        const binding = target.binding;
        safely(() => createEffectGraphActions(clip.id, binding.effectId).toggleBypass(binding.nodeId));
        return;
      }
      // Expanded effect groups no longer contain their root proxy node.
      const rootBinding = graph?.nodes.find(node => node.id === id)?.binding;
      const effectId = graph?.groups?.find(group => group.bypassNodeId === id)?.effectId
        ?? (rootBinding?.kind === 'clip-effect' ? rootBinding.effectId : undefined);
      if (!effectId) { route(id, (actions, node) => actions.toggleBypass(localId(node))); return; }
      safely(() => {
        const state = readTimelineRuntimeState(useTimelineStore), current = resolveClipOperatorOwner(state.clips.find(candidate => candidate.id === clip?.id), effectId, state.clips);
        if (!current || state.isExporting || state.tracks.find(track => track.id === current.trackId)?.locked) throw new Error(translate('The clip is locked or exporting.'));
        const effect = findClipOperatorEffect(current, effectId);
        if (!effect) return;
        // Bypass never re-attaches a free-standing group; reconnecting its cables does.
        if (effect.detached) throw new Error(translate('{name} stands outside the clip chain and does not render. Connect it between two chain nodes to use it.', { name: effect.name || effect.type }));
        clipWorkspaceBatch('Toggle effect group bypass', () => {
          if (effect.type === 'audio-math') state.setClipAudioEffectInstanceEnabled(current.id, effect.id, !effect.enabled);
          else state.setClipEffectEnabled(current.id, effect.id, !effect.enabled);
        });
      });
    },
    deleteNode: (id: string) => {
      // A folder (a collapsed node group, also in a marquee selection) goes as a whole, as its
      // context menu's Delete Group does; it is no node of the effect graph itself.
      const folder = graph?.nodes.find(node => node.id === id);
      if (folder?.binding?.kind === 'operator-group') {
        const { effectId, groupId } = folder.binding;
        safely(() => {
          if (!clip || !effectId) throw new Error(translate('Delete the folder {name} from its context menu.', { name: folder.label }));
          createEffectGraphActions(clip.id, effectId).deleteGroup(groupId.split('/').at(-1)!);
        });
        return;
      }
      route(id, (actions, node) => actions.deleteNode(localId(node)));
    },
    connectPorts: (c: NodeGraphConnectionRequest) => safely(() => {
      if (graph?.nodes.find(node => node.id === c.fromNodeId)?.outputs.find(port => port.id === c.fromPortId)?.metadata?.readOnly
        || graph?.nodes.find(node => node.id === c.toNodeId)?.inputs.find(port => port.id === c.toPortId)?.metadata?.readOnly) return;
      const artifact = graph?.nodes.find(n => n.id === c.fromNodeId)?.outputs.find(p => p.id === c.fromPortId)?.metadata?.sourceArtifact;
      if (artifact && clip) {
        const visible = graph?.nodes.find(n => n.id === c.toNodeId), port = visible?.inputs.find(p => p.id === c.toPortId);
        const endpoint = port?.metadata?.groupEndpoint;
        const node = endpoint ? graph?.expandedNodes?.find(n => n.id === endpoint.nodeId) : visible;
        const target = port?.metadata?.artifactTarget ?? (node?.binding?.kind === 'effect-operator'
          ? { effectId: node.binding.effectId, nodeId: node.binding.nodeId, portId: endpoint?.portId ?? c.toPortId } : undefined);
        if (!target) throw new Error(translate('Connect this artifact to a compatible Face Cables input.'));
        connectSourceArtifact(clip.id, artifact, target); return;
      }
      const resolve = (id: string, port: string, direction: 'input' | 'output') => {
        const node = graph?.nodes.find(n => n.id === id), endpoint = (direction === 'input' ? node?.inputs : node?.outputs)?.find(p => p.id === port)?.metadata?.groupEndpoint;
        return endpoint ?? { nodeId: id, portId: port };
      };
      const a = resolve(c.fromNodeId, c.fromPortId, 'output'), b = resolve(c.toNodeId, c.toPortId, 'input');
      const targets = graph?.nodes.find(node => node.id === c.toNodeId)?.inputs.find(port => port.id === c.toPortId)?.metadata?.groupEndpoints;
      c = { fromNodeId: a.nodeId, fromPortId: a.portId, toNodeId: b.nodeId, toPortId: b.portId };
      const from = (graph?.expandedNodes ?? graph?.nodes)?.find(n => n.id === c.fromNodeId), to = (graph?.expandedNodes ?? graph?.nodes)?.find(n => n.id === c.toNodeId);
      // Said, not skipped: a caller holding a newer graph than this one would count a connection that never happened.
      if (!from || !to) throw new Error(translate('{id} is not in this graph yet.', { id: !from ? c.fromNodeId : c.toNodeId }));
      if (from.binding?.kind === 'parameter-source' && clip) {
        const property = to.inputs.find(port => port.id === c.toPortId)?.metadata?.controlProperty;
        if (property) setParameterSourceBinding(clip.id, property, { source: { nodeId: from.binding.nodeId, portId: c.fromPortId }, enabled: true });
        else if (to.binding?.kind === 'parameter-source') connectControlNodes(clip.id,
          { nodeId: from.binding.nodeId, portId: c.fromPortId }, { nodeId: to.binding.nodeId, portId: c.toPortId });
        else throw new Error(translate('Connect to a supported parameter input or another control source.'));
        return;
      }
      if (to.binding?.kind === 'parameter-source' || to.inputs.find(port => port.id === c.toPortId)?.metadata?.controlProperty) {
        throw new Error(translate('Use a parameter-control source. For timeline curves, add a Keyframes control source.'));
      }
      if (targets && targets.length > 1 && clip && from.binding?.kind === 'effect-operator' && to.binding?.kind === 'effect-operator'
        && from.binding.effectId === to.binding.effectId) {
        editCompositionInput(clip.id, to.binding.effectId, targets.map(endpoint => ({ nodeId: endpoint.nodeId.split('/').at(-1)!, portId: endpoint.portId })),
          { nodeId: localId(from), portId: a.portId }); return;
      }
      if (from.binding?.kind === 'keyframe-node') {
        const property = to.inputs.find(p => p.id === c.toPortId)?.metadata?.animationProperty;
        if (!property || !clip) throw new Error(translate('Connect the curve to an animation parameter.'));
        connectKeyframeNode(clip.id, from.binding.nodeId, property as AnimatableProperty, c.fromPortId);
        return;
      }
      const boundary = (node: NodeGraphNode, port: string) => !node.groupId || !node.id.includes('/') || port.startsWith('group-');
      if (boundary(from, c.fromPortId) && boundary(to, c.toPortId)) {
        if (from.groupId === 'scene3d' || to.groupId === 'scene3d') {
          const cable = clip?.effects.find(e => e.type === 'face-cables' && e.enabled && e.params.scene3D);
          if (!cable) throw new Error(translate('Use the effect order controls to move effects around the 3D render.'));
          const effectNode = (node: NodeGraphNode) => graph?.groups?.find(g => g.id === node.groupId)?.proxyId ?? node.id;
          base?.connectPorts({ fromNodeId: from.groupId === 'scene3d' ? `effect-${cable.id}` : effectNode(from), fromPortId: 'output',
            toNodeId: to.groupId === 'scene3d' ? `effect-${cable.id}` : effectNode(to), toPortId: 'input' });
          return;
        }
        const proxy = (node: NodeGraphNode) => graph?.groups?.find(g => g.id === node.groupId)?.proxyId ?? node.id;
        base?.connectPorts({ fromNodeId: proxy(from), fromPortId: c.fromPortId.replace(/^group-out-/, ''),
          toNodeId: proxy(to), toPortId: c.toPortId.replace(/^group-in-/, '') });
        return;
      }
      if (from.groupId !== to.groupId || c.fromPortId.startsWith('group-') || c.toPortId.startsWith('group-')) throw new Error(translate('Use the Clip input/output ports to reorder effect groups.'));
      bindingActions(to)?.connectPorts({ ...c, fromNodeId: localId(from), toNodeId: localId(to) });
    }),
    disconnectEdge: (id: string) => safely(() => {
      if (clip && id.startsWith('control-target:')) { setParameterSourceBinding(clip.id, decodeURIComponent(id.slice('control-target:'.length)), { source: undefined, enabled: undefined }); return; }
      if (clip?.nodeGraph?.parameterSources?.graph.edges.some(edge => edge.id === id)) { disconnectControlEdge(clip.id, id); return; }
      if (graph?.edges.find(edge => edge.id === id)?.readOnly) throw new Error(translate('This cable is derived from the clip (its source, text or a recorded bake) and cannot be unplugged.'));
      for (const animation of clip?.nodeGraph?.keyframeNodes ?? []) for (const channel of animation.channels) {
        for (const property of [channel.property, ...channel.targets.map(t => t.property)]) {
          if (id === keyframeEdgeId(animation.id, property)) { disconnectKeyframeNode(clip!.id, animation.id, property); return; }
        }
      }
      const edge = graph?.edges.find(e => e.id === id); let node = graph?.nodes.find(n => n.id === edge?.toNodeId);
      if (!edge || !node) return;
      const artifactTarget = node.inputs.find(p => p.id === edge.toPortId)?.metadata?.artifactTarget;
      if (artifactTarget && clip) { createEffectGraphActions(clip.id, artifactTarget.effectId).disconnectEdge(id.slice(id.lastIndexOf('/') + 1)); return; }
      const endpoint = node.inputs.find(p => p.id === edge.toPortId)?.metadata?.groupEndpoint;
      const targets = node.inputs.find(p => p.id === edge.toPortId)?.metadata?.groupEndpoints;
      if (targets && targets.length > 1 && clip && node.binding?.kind === 'operator-group' && node.binding.effectId) {
        editCompositionInput(clip.id, node.binding.effectId, targets.map(endpoint => ({ nodeId: endpoint.nodeId.split('/').at(-1)!, portId: endpoint.portId }))); return;
      }
      if (endpoint) node = graph?.expandedNodes?.find(n => n.id === endpoint.nodeId) ?? node;
      // Cutting a chain cable frees the effect group it feeds (or the last one before the output).
      const freed = graph ? chainCutEffect(graph, edge) : undefined;
      if (freed && clip) { detachEffect(clip.id, freed); return; }
      if (edge.toPortId.startsWith('group-') || edge.fromPortId.startsWith('group-')) throw new Error(translate('Reconnect the Clip input/output ports to reorder effects, or bypass an effect to skip it.'));
      // Built-in stage links are rebuilt from the clip; a cut would silently snap back.
      const fromNode = graph?.nodes.find(n => n.id === edge.fromNodeId);
      if (['texture', 'scene', 'geometry'].includes(edge.type) && BUILT_IN_CHAIN.has(fromNode?.binding?.kind ?? '') && BUILT_IN_CHAIN.has(node.binding?.kind ?? '')) {
        throw new Error(translate('Built-in chain links (Source, Transform, Masks, Color, Output) cannot be unplugged. Bypass a stage to skip it, or cut the cable into an effect to take that effect out.'));
      }
      bindingActions(node)?.disconnectEdge(id.slice(id.lastIndexOf('/') + 1));
    }),
    setAllGroupsCollapsed: (collapsed: boolean) => safely(() => {
      if (clip) setWorkspaceClipGroupsCollapsed([clip.id], collapsed, graph ? new Map([[clip.id, graph]]) : undefined);
    }),
    toggleGroup: (id: string) => safely(() => {
      if (!clip) return;
      const state = readTimelineRuntimeState(useTimelineStore), current = state.clips.find(c => c.id === clip.id)!;
      if (state.isExporting || state.tracks.find(t => t.id === current.trackId)?.locked) throw new Error(translate('The clip is locked or exporting.'));
      const model = current.nodeGraph ?? createClipNodeGraphState(current);
      clipWorkspaceBatch('Toggle node group', () => {
        state.updateClip(current.id, { nodeGraph: { ...model, groups: { ...model.groups,
          [id]: { ...model.groups?.[id], collapsed: !(model.groups?.[id]?.collapsed ?? graph?.groups?.find(group => group.id === id)?.collapsed ?? false) } } } });
      });
    }),
  };
}
