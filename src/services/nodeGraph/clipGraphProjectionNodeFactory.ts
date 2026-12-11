import { getAudioEffect, hasAudioEffect } from '../../engine/audio/AudioEffectRegistry';
import { sourceArtifactPorts } from './sourceArtifactPorts';
import { getEffectDisplayName } from '../../effects';
import { hasTextSourceGraph } from './textGraphProjection';
import { DEFAULT_TRANSFORM } from '../../stores/timeline/constants';
import { ensureColorCorrectionState, getActiveColorVersion } from '../../types/colorCorrection';
import {
  appendAudioAnalysisPorts,
  hasAnyAudioAnalysisRef,
  hasAudioAnalysisSurface,
  isAudioAnalysisSeededInput,
  resolveLinkedAudioClip,
  summarizeAudioAnalysisOutputs,
} from './clipGraphProjectionAudio';
import type { AudioEffectInstance, Effect, TimelineClip, TimelineTrack } from './clipGraphProjectionDomain';
import { clonePort, edge, inputPort, outputPort } from './clipGraphProjectionGraph';
import { getClipFlockGraphId } from './clipGraphFlockProjection';
import { FLOCKING_EFFECT_TYPE, flockingEffectOf } from '../flock/flockEffect';
import {
  AUDIO_LANE_Y,
  AUDIO_ANALYSIS_LANE_Y,
  MAIN_LANE_Y,
  NODE_SPACING_X,
  type ClipNodeGraphBuildOptions,
  type NodeGraphChainHead,
} from './clipGraphProjectionShared';
import type {
  ClipCustomNodeDefinition,
  ClipNodeGraphForcedBuiltIn,
  NodeGraphEdge,
  NodeGraphNode,
  NodeGraphPort,
  NodeGraphSignalType,
} from './types';
import { msg } from '../../i18n';
import { localizedText } from '../../utils/localizedDetail';
export function isVisualSource(clip: TimelineClip): boolean {
  return clip.source?.type !== 'audio';
}

export function sourceOutputType(clip: TimelineClip): NodeGraphSignalType {
  if (hasTextSourceGraph(clip)) return 'text';
  switch (clip.source?.type) {
    case 'model':
    case 'gaussian-avatar':
    case 'gaussian-splat':
    case 'flock':
      return 'geometry';
    case 'audio':
      return 'audio';
    default:
      return 'texture';
  }
}

function describeSource(clip: TimelineClip, track?: TimelineTrack): string {
  const sourceType = clip.source?.type ?? 'unknown';
  // English in the graph (tool results); nodeText() shows the template in the interface language.
  return localizedText(msg('{track} source: {type}'), {
    track: track ? { name: `${track.name} ${track.type}` } : { label: msg('Timeline clip') }, type: { name: sourceType } });
}

function describeLinkedSource(
  clip: TimelineClip,
  track: TimelineTrack | undefined,
  audioClip: TimelineClip | undefined,
  linkedTrack?: TimelineTrack | null,
): string {
  const description = describeSource(clip, track);
  if (!audioClip || audioClip.id === clip.id) {
    return description;
  }

  const sourceType = clip.source?.type ?? 'unknown';
  return localizedText(msg('{track} source: {type}; audio from {audio}'), {
    track: track ? { name: `${track.name} ${track.type}` } : { label: msg('Timeline clip') }, type: { name: sourceType },
    audio: linkedTrack ? { name: `${linkedTrack.name} ${linkedTrack.type}` } : { label: msg('linked audio clip') } });
}

export function transformIsDefault(clip: TimelineClip): boolean {
  const transform = clip.transform;
  return (
    transform.opacity === DEFAULT_TRANSFORM.opacity &&
    transform.blendMode === DEFAULT_TRANSFORM.blendMode &&
    transform.position.x === DEFAULT_TRANSFORM.position.x &&
    transform.position.y === DEFAULT_TRANSFORM.position.y &&
    (transform.position.z ?? 0) === (DEFAULT_TRANSFORM.position.z ?? 0) &&
    transform.scale.x === DEFAULT_TRANSFORM.scale.x &&
    transform.scale.y === DEFAULT_TRANSFORM.scale.y &&
    (transform.scale.z ?? 1) === (DEFAULT_TRANSFORM.scale.z ?? 1) &&
    (transform.scale.all ?? 1) === (DEFAULT_TRANSFORM.scale.all ?? 1) &&
    transform.rotation.x === DEFAULT_TRANSFORM.rotation.x &&
    transform.rotation.y === DEFAULT_TRANSFORM.rotation.y &&
    transform.rotation.z === DEFAULT_TRANSFORM.rotation.z &&
    (clip.speed ?? 1) === 1 &&
    clip.reversed !== true
  );
}

export function hasActiveMasks(clip: TimelineClip): boolean {
  return clip.masks?.some((mask) => mask.enabled !== false) ?? false;
}

export function hasColorGraph(clip: TimelineClip): boolean {
  return clip.colorCorrection?.enabled === true;
}

/** A switched-off stage stays in the graph as bypassed, so its Byp can switch it back on. */
export function hasMaskStack(clip: TimelineClip): boolean {
  return (clip.masks?.length ?? 0) > 0;
}

export function hasColorState(clip: TimelineClip): boolean {
  return !!clip.colorCorrection;
}

export function hasForcedBuiltInNode(clip: TimelineClip, node: ClipNodeGraphForcedBuiltIn): boolean {
  return clip.nodeGraph?.forcedBuiltIns?.includes(node) ?? false;
}

export function isAudioEffect(effect: Effect): boolean {
  return hasAudioEffect(effect.type);
}

export function createSourceNode(
  clip: TimelineClip,
  track?: TimelineTrack,
  options: ClipNodeGraphBuildOptions = {},
): NodeGraphNode {
  const outputs: NodeGraphPort[] = [];
  const primaryOutput = sourceOutputType(clip);
  const linkedClip = options.linkedClip ?? undefined;
  const audioClip = resolveLinkedAudioClip(clip, linkedClip);
  const audioAnalysisOutputStart = outputs.length;

  outputs.push(outputPort(
    primaryOutput,
    primaryOutput,
    primaryOutput,
    primaryOutput === 'audio'
      ? { semanticKind: 'audio-source', targetClipId: audioClip?.id ?? clip.id, available: true, previewable: true }
      : undefined,
  ));
  outputs.push(outputPort('time', msg('time'), 'time'));
  outputs.push(outputPort('metadata', msg('metadata'), 'metadata'));
  outputs.push(...sourceArtifactPorts(clip, options.faceTrackingAvailable));

  if (audioClip && primaryOutput !== 'audio') {
    outputs.push(outputPort('audio', msg('audio'), 'audio', {
      semanticKind: 'audio-source',
      targetClipId: audioClip.id,
      available: true,
      previewable: true,
    }));
  }

  if (audioClip && hasAudioAnalysisSurface(audioClip)) {
    appendAudioAnalysisPorts(outputs, audioClip);
  }
  const analysisOutputs = outputs.slice(audioAnalysisOutputStart).filter((port) => (
    port.metadata?.generateAction?.type === 'generate-audio-analysis'
  ));
  const hasAnalysisOutputs = analysisOutputs.length > 0;

  return {
    id: 'source',
    kind: 'source',
    runtime: 'builtin',
    label: audioClip && audioClip.id !== clip.id
      ? localizedText(msg('{type} + audio Source'), { type: { name: clip.source?.type ?? 'Unknown' } })
      : localizedText(msg('{type} Source'), { type: { name: clip.source?.type ?? 'Unknown' } }),
    description: describeLinkedSource(clip, track, audioClip, options.linkedTrack),
    sourceType: clip.source?.type,
    inputs: [],
    outputs,
    params: {
      startTime: clip.startTime,
      duration: clip.duration,
      inPoint: clip.inPoint,
      outPoint: clip.outPoint,
      ...(audioClip && audioClip.id !== clip.id ? { linkedAudioClipId: audioClip.id } : {}),
      ...(hasAnalysisOutputs ? {
        sourceRefs: hasAnyAudioAnalysisRef(audioClip?.audioState?.sourceAnalysisRefs),
        processedRefs: hasAnyAudioAnalysisRef(audioClip?.audioState?.processedAnalysisRefs),
        ...summarizeAudioAnalysisOutputs(outputs),
      } : {}),
    },
    layout: { x: 0, y: MAIN_LANE_Y },
    domain: 'clip',
    binding: { kind: 'clip-source' },
    // Legacy flock hosts without a Flocking effect keep the graph on their source.
    ...(clip.source?.type === 'flock' && !flockingEffectOf(clip) ? { subgraphId: getClipFlockGraphId(clip.id) } : {}),
  };
}
export function createTransformNode(depth: number, signalType: NodeGraphSignalType, clip: TimelineClip): NodeGraphNode {
  return {
    id: 'transform',
    kind: 'transform',
    runtime: 'builtin',
    label: msg('Transform'),
    description: msg('Clip transform, opacity, blend mode, speed, and reverse state.'),
    inputs: [inputPort('input', signalType, signalType)],
    outputs: [outputPort('output', signalType, signalType)],
    params: {
      opacity: clip.transform.opacity,
      blendMode: clip.transform.blendMode,
      x: clip.transform.position.x,
      y: clip.transform.position.y,
      scaleX: clip.transform.scale.x,
      scaleY: clip.transform.scale.y,
      rotation: clip.transform.rotation.z,
      speed: clip.speed ?? 1,
      reversed: clip.reversed === true,
    },
    layout: { x: depth * NODE_SPACING_X, y: MAIN_LANE_Y },
    domain: 'clip',
    binding: { kind: 'clip-transform' },
  };
}

export function createMaskNode(depth: number, signalType: NodeGraphSignalType, clip: TimelineClip): NodeGraphNode {
  const maskCount = clip.masks?.filter((mask) => mask.enabled !== false).length ?? 0;
  return {
    id: 'mask',
    kind: 'mask',
    runtime: 'builtin',
    label: msg('Masks'),
    description: msg('Active clip masks applied to the visual signal.'),
    inputs: [
      inputPort('input', signalType, signalType),
      inputPort('mask', msg('mask'), 'mask'),
    ],
    outputs: [outputPort('output', signalType, signalType)],
    // Byp switches every mask of the stack off/on (masks keep their own enabled flags).
    params: { masks: maskCount, bypassable: (clip.masks?.length ?? 0) > 0, enabled: maskCount > 0 || !clip.masks?.length },
    layout: { x: depth * NODE_SPACING_X, y: MAIN_LANE_Y },
    domain: 'clip',
    binding: { kind: 'clip-mask-stack' },
  };
}

export function createColorNode(depth: number, signalType: NodeGraphSignalType, clip: TimelineClip): NodeGraphNode {
  const activeVersion = getActiveColorVersion(ensureColorCorrectionState(clip.colorCorrection));

  return {
    id: 'color',
    kind: 'color',
    runtime: 'builtin',
    label: msg('Color Graph'),
    description: msg('Clip color-correction graph compiled for preview and export.'),
    inputs: [inputPort('input', signalType, signalType)],
    outputs: [outputPort('output', signalType, signalType)],
    params: {
      nodes: activeVersion?.nodes.length ?? 0,
      version: activeVersion?.name ?? msg('Active'),
      bypassable: !!clip.colorCorrection,
      enabled: clip.colorCorrection?.enabled !== false,
    },
    layout: { x: depth * NODE_SPACING_X, y: MAIN_LANE_Y },
    domain: 'color',
    binding: { kind: 'clip-color-correction' },
    subgraphId: activeVersion ? `clip-graph:${clip.id}:color:${activeVersion.id}` : undefined,
  };
}

export function createEffectNode(
  effect: Effect,
  depth: number,
  laneY: number,
  signalType: NodeGraphSignalType,
  targetClipId?: string,
): NodeGraphNode {
  const paramCount = Object.keys(effect.params ?? {}).length;
  return {
    id: `effect-${effect.id}`,
    kind: 'effect',
    runtime: 'builtin',
    // New effects are named after their type id; cards show the registered name (Gaussian Blur).
    label: effect.name ? getEffectDisplayName(effect) : effect.type,
    description: `${effect.enabled === false ? 'Disabled ' : ''}${effect.type} effect`,
    inputs: [inputPort('input', signalType, signalType)],
    outputs: [outputPort('output', signalType, signalType)],
    params: {
      enabled: effect.enabled !== false,
      params: paramCount,
      ...(targetClipId ? { targetClipId } : {}),
    },
    layout: { x: depth * NODE_SPACING_X, y: laneY },
    domain: 'clip',
    binding: { kind: 'clip-effect', effectId: effect.id },
  };
}

/** An effect node of this clip; the Flocking effect opens the clip's flock graph. */
export function createClipEffectNode(clip: TimelineClip, effect: Effect, depth: number, laneY: number, signalType: NodeGraphSignalType): NodeGraphNode {
  const node = createEffectNode(effect, depth, laneY, signalType);
  return effect.type === FLOCKING_EFFECT_TYPE && clip.flock ? { ...node, subgraphId: getClipFlockGraphId(clip.id) } : node;
}

export function createAudioEffectInstanceNode(
  effect: AudioEffectInstance,
  depth: number,
  laneY = AUDIO_LANE_Y,
  targetClipId?: string,
): NodeGraphNode {
  const descriptor = getAudioEffect(effect.descriptorId);
  const paramCount = Object.keys(effect.params ?? {}).length;

  return {
    id: `audio-effect-${effect.id}`,
    kind: 'effect',
    runtime: 'builtin',
    label: descriptor?.name ?? effect.descriptorId,
    description: `${effect.enabled === false ? 'Disabled ' : ''}${effect.descriptorId} registry audio effect`,
    inputs: [inputPort('input', msg('audio'), 'audio')],
    outputs: [outputPort('output', msg('audio'), 'audio')],
    params: {
      enabled: effect.enabled !== false,
      params: paramCount,
      descriptorId: effect.descriptorId,
      automationMode: effect.automationMode ?? 'none',
      ...(targetClipId ? { targetClipId } : {}),
    },
    layout: { x: depth * NODE_SPACING_X, y: laneY },
    domain: 'audio',
    binding: { kind: 'clip-audio-effect-instance', effectId: effect.id },
  };
}

export function createCustomNode(definition: ClipCustomNodeDefinition, depth: number, laneY = MAIN_LANE_Y): NodeGraphNode {
  const promptState = definition.ai.prompt.trim().length > 0 ? 'configured' : 'empty';
  return {
    id: definition.id,
    kind: 'custom',
    runtime: definition.runtime,
    label: definition.label,
    description: definition.description ?? msg('AI-authored custom node. Draft nodes are deterministic pass-through graph nodes.'),
    inputs: definition.inputs.map(clonePort),
    outputs: definition.outputs.map(clonePort),
    params: {
      status: definition.status,
      prompt: promptState,
      bypassed: definition.bypassed === true,
      ...(definition.params ?? {}),
    },
    layout: { x: depth * NODE_SPACING_X, y: laneY },
    domain: 'custom',
    binding: { kind: 'clip-custom-node', nodeId: definition.id },
  };
}

export function createOutputNode(
  depth: number,
  clip: TimelineClip,
  signalType: NodeGraphSignalType,
  includeAudioInput = false,
): NodeGraphNode {
  const inputs = [
    inputPort('input', signalType, signalType),
    ...(includeAudioInput ? [inputPort('audio', msg('audio'), 'audio')] : []),
    inputPort('time', msg('time'), 'time'),
    inputPort('metadata', msg('metadata'), 'metadata'),
  ];

  return {
    id: 'output',
    kind: 'output',
    runtime: 'builtin',
    label: msg('Clip Output'),
    description: msg('Final signal consumed by the timeline, preview, and export layer builders.'),
    inputs,
    outputs: [outputPort('clip', msg('timeline'), 'timeline')],
    params: {
      duration: clip.duration,
      outPoint: clip.outPoint,
    },
    layout: { x: depth * NODE_SPACING_X, y: MAIN_LANE_Y },
    domain: 'clip',
    binding: { kind: 'clip-output' },
  };
}

export function appendProcessingNode(
  nodes: NodeGraphNode[],
  edges: NodeGraphEdge[],
  previousNodeId: string,
  previousPortId: string,
  node: NodeGraphNode,
  signalType: NodeGraphSignalType,
): NodeGraphChainHead {
  nodes.push(node);
  edges.push(edge(previousNodeId, previousPortId, node.id, 'input', signalType));
  return { nodeId: node.id, portId: 'output' };
}

export function appendAudioProcessingNodes(
  nodes: NodeGraphNode[],
  edges: NodeGraphEdge[],
  chain: NodeGraphChainHead,
  audioClip: TimelineClip,
  depth: number,
  laneY: number,
): { chain: NodeGraphChainHead; depth: number } {
  let audioChain = chain;
  let audioDepth = depth;
  const registryAudioEffects = audioClip.audioState?.effectStack ?? [];
  const legacyAudioEffects = audioClip.effects.filter(isAudioEffect);

  for (const effect of registryAudioEffects) {
    audioChain = appendProcessingNode(
      nodes,
      edges,
      audioChain.nodeId,
      audioChain.portId,
      createAudioEffectInstanceNode(effect, audioDepth, laneY, audioClip.id),
      'audio',
    );
    audioDepth += 1;
  }

  for (const effect of legacyAudioEffects) {
    audioChain = appendProcessingNode(
      nodes,
      edges,
      audioChain.nodeId,
      audioChain.portId,
      createEffectNode(effect, audioDepth, laneY, 'audio', audioClip.id),
      'audio',
    );
    audioDepth += 1;
  }

  return { chain: audioChain, depth: audioDepth };
}

export function isMainSignalCustomNode(
  definition: ClipCustomNodeDefinition,
  primarySignal: NodeGraphSignalType,
): boolean {
  const input = definition.inputs.find((port) => port.id === 'input');
  const output = definition.outputs.find((port) => port.id === 'output');
  return input?.type === primarySignal &&
    output?.type === primarySignal &&
    !isAudioAnalysisSeededInput(input);
}

export function customNodeLaneY(definition: ClipCustomNodeDefinition): number {
  const primaryInput = definition.inputs.find((port) => port.id === 'input');
  return isAudioAnalysisSeededInput(primaryInput) ? AUDIO_ANALYSIS_LANE_Y : MAIN_LANE_Y;
}
