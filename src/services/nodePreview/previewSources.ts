import { readTimelineRuntimeState } from '../timeline/timelineRuntimeCoordinator';
import { findClipOperatorEffect } from '../operators/clipOperatorGraphOwner';
import { audioOperatorPreview } from './audioOperatorPreviews';
import { useTimelineStore } from '../../stores/timeline';
import type { TimelineClip } from '../../types/timeline';
import type { AnimatableProperty } from '../../types/animationProperties';
import { landmarkRuntime } from '../landmarkTracking/landmarkRuntime';
import { faceTrackKey, samplePreciseFace } from '../landmarkTracking/preciseFaceSampling';
import { FACE_CABLE_ANCHORS } from '../faceCables/cableData';
import { effectOperatorGraph, isComputeImageEffectType, isImageGraphEffectType } from '../operators/effectGraphOwner';
import { sampleOperatorParameter, graphInputNodes } from '../operators/effectGraph';
import { clipLocalToKeyframeTime } from '../flock/time/flockKeyframeTime';
import { interpolateKeyframes } from '../../utils/keyframeInterpolation';
import { renderedSourcePreview, sourcePreview, withoutPicturePreview } from './sourcePreview';
import { nodeValueText } from './nodeValueFormat';
import { createParameterSourceEvaluator } from '../parameterSources/parameterSourceEvaluation';
import { applyParameterSourcesToEffects } from '../parameterSources/parameterSourceRendering';
import { TEXT_NODE_STAGES } from '../text/textNodeStages';
import { sampleTextProperties } from '../text/textAnimation';
import { createCaptionFrameModel } from '../captions/captionRuntime';
import type { PreviewFrame, PreviewRequest } from './previewTypes';
import type { PreviewArtifactReader } from './PreviewArtifactReader';
import { NO_RENDERED_OUTPUT, nodePreviewTextureTap } from './NodePreviewTextureTap';
import { getOrderedRuntimeNodes } from '../../types/colorCorrection';
import { scenePreview } from './scenePreviews';
import { sceneValuePreview } from './sceneValuePreviews';
import { getEffectOperator } from '../operators/operatorRegistry';
import { flockPreview } from './flockPreviews';
import { voxelPreview } from './voxelPreviews';
import { geometryPreview } from './geometryPreviews';
import { WEAVE_EFFECT_TYPE } from '../operators/geometry/weaveGraph';
import { weaveSimulationClock } from '../operators/geometry/strandsLayerSource';
import { imageOperatorKnownValues, imageOperatorValuePreview } from './imageOperatorPreviews';
import { imageOperatorPreviewStage, isImageOperatorTextureSignal } from './imageOperatorPreviewStages';
import { analogSignalNodePreview, analogSignalPreviewProducerNode } from './analogSignalPreviews';
import type { AnalogSignalPreviewTarget } from './analogSignalPreviewStages';
import { computeImageOperatorValuePreview } from './computeImageOperatorPreviews';
import { memoryImageOperatorPreviewTap } from './memoryImageOperatorPreviews';
import { msg, t } from '../../i18n';

/** Domain adapters read authoritative runtime data; opening a viewer never runs analysis or a bake. */
export function produceNodePreview(request: PreviewRequest, artifacts?: PreviewArtifactReader): PreviewFrame | Promise<PreviewFrame> {
  const clip = readTimelineRuntimeState(useTimelineStore).clips.find(value => value.id === (request.node.params?.targetClipId ?? request.clipId));
  const frame = previewFrame(request, clip, artifacts);
  return frame instanceof Promise && clip ? frame.then(value => explainEmptyRender(value, request, clip)) : frame;
}

/** A stage the renderer never reached usually means the playhead is elsewhere; say so on the card. */
export function explainEmptyRender(frame: PreviewFrame, request: PreviewRequest, clip: Pick<TimelineClip, 'startTime' | 'duration'>): PreviewFrame {
  const outside = request.time < clip.startTime || request.time >= clip.startTime + clip.duration;
  return outside && frame.label === NO_RENDERED_OUTPUT ? { ...frame, label: msg('Playhead is outside this clip') } : frame;
}

function previewFrame(request: PreviewRequest, clip: TimelineClip | undefined, artifacts?: PreviewArtifactReader): PreviewFrame | Promise<PreviewFrame> {
  const state = readTimelineRuntimeState(useTimelineStore);
  const base = { key: request.key, revision: request.revision, time: request.time, aspectRatio: request.node.preview?.aspectRatio };
  const missing = (label: string): PreviewFrame => ({ ...base, status: 'missing', label });
  if (!clip) return missing(msg('Clip unavailable'));
  const localTime = Math.max(0, Math.min(clip.duration, request.time - clip.startTime));
  const sourceTime = state.getSourceTimeForClip(clip.id, localTime), binding = request.node.binding;
  if (binding?.kind === 'parameter-source' || request.port?.metadata?.controlProperty) {
    try {
      const evaluator = createParameterSourceEvaluator(clip, state.clipKeyframes.get(clip.id) ?? [], localTime);
      const property = request.port?.metadata?.controlProperty;
      const nodeId = binding?.kind === 'parameter-source' ? binding.nodeId : '';
      // A node viewer without a chosen port shows the node's own preview port, else its first output:
      // multi-output controls (Gait Cycle, Limb IK) have no 'value' output.
      const output = request.port?.direction === 'output' ? request.port.id
        : request.node.preview?.portId ?? request.node.outputs[0]?.id ?? 'value';
      const value = property ? evaluator.resolve(property).value : request.port?.direction === 'input'
        ? evaluator.evaluateInput(nodeId, request.port.id) : evaluator.evaluateNode({ nodeId, portId: output });
      return { ...base, status: 'live', label: nodeValueText(value), presentation: 'text', drawing: { kind: 'number', value: nodeValueText(value), caption: msg('Parameter source') } };
    } catch (error) { return { ...base, status: 'error', label: error instanceof Error ? error.message : String(error) }; }
  }
  const semantic = request.port?.metadata?.semanticKind;
  if (clip.textProperties && (binding?.kind === 'clip-text' || binding?.kind === 'clip-source' && request.port?.type === 'text')) {
    const stage = binding.kind === 'clip-text' ? binding.stage : 'content';
    if (stage === 'render' && request.port?.type === 'texture') return sourcePreview(request, clip, sourceTime);
    const properties = sampleTextProperties(clip.textProperties, state.clipKeyframes.get(clip.id) ?? [], localTime);
    const content = clip.captionProperties ? createCaptionFrameModel({ captionClip: clip, clips: state.clips, tracks: state.tracks,
      timelineTime: request.time, resolveSourceTime: (source, time) => state.getSourceTimeForClip(source.id, time - source.startTime) })?.tokens.map(token => token.text).join(' ') ?? '' : properties.text;
    const lines = stage === 'content' ? content.split('\n')
      : TEXT_NODE_STAGES[stage].fields.flatMap(field => {
        const value = properties[field];
        return value === undefined || typeof value === 'object' ? [] : [`${field}: ${value}`];
      });
    return { ...base, status: 'live', presentation: 'text', label: TEXT_NODE_STAGES[stage].label,
      drawing: { kind: 'text', lines: lines.length ? lines : [msg('Empty text')] } };
  }
  if (binding?.kind === 'flock-node') return flockPreview(request, clip, sourceTime, state.clipKeyframes.get(clip.id) ?? []);
  if (binding?.kind === 'effect-operator') {
    const effect = findClipOperatorEffect(clip, binding.effectId);
    if (effect?.type === 'audio-math') return audioOperatorPreview({ ...request, clipId: clip.id }, effect);
    if (effect?.type === 'voxel-relief') return voxelPreview(request, clip, effect, state.clipKeyframes.get(clip.id) ?? [], localTime);
    if (effect?.type === WEAVE_EFFECT_TYPE) {
      // Driven values (a node source, the Constant mode) as the render reads them (buildStrandsLayerSources).
      const keys = state.clipKeyframes.get(clip.id) ?? [];
      const [driven] = applyParameterSourcesToEffects(clip, keys, localTime, [effect]);
      return geometryPreview(request, driven, keys, localTime, weaveSimulationClock(clip),
        { timelineStart: clip.startTime, bindings: clip.nodeGraph?.parameterSources?.targets });
    }
    if (effect && isComputeImageEffectType(effect.type)) {
      const preview = computeImageOperatorValuePreview(request, clip, effect, state.clipKeyframes.get(clip.id) ?? [], localTime);
      if (preview) return preview;
      const signal = request.port?.metadata?.semanticKind;
      if (request.port && binding.operator !== 'image.frame' && isImageOperatorTextureSignal(signal)) {
        return nodePreviewTextureTap.request(imageOperatorPreviewStage({ effectId: effect.id, nodeId: binding.nodeId,
          portId: request.port.id, direction: request.port.direction }), request);
      }
    }
    if (effect && isImageGraphEffectType(effect.type)) {
      const keys = state.clipKeyframes.get(clip.id) ?? [];
      const valuePreview = imageOperatorValuePreview(request, clip, effect, keys, localTime);
      if (valuePreview) return valuePreview;
      const port = request.port;
      const signal = port?.metadata?.semanticKind;
      if (port && binding.operator === 'source.memory-window' && (signal === 'operator:uint32-texture' || port.id === 'metadata')) {
        return memoryImageOperatorPreviewTap.request({ effectId: effect.id, nodeId: binding.nodeId,
          portId: port.id, direction: port.direction }, request);
      }
      if (port && binding.operator !== 'image.frame' && isImageOperatorTextureSignal(signal)) {
        const knownValues = imageOperatorKnownValues(request, clip, effect, keys, localTime);
        return nodePreviewTextureTap.request(imageOperatorPreviewStage({ effectId: effect.id, nodeId: binding.nodeId,
          portId: port.id, direction: port.direction }), request).then(frame => knownValues.length ? { ...frame, values: knownValues } : frame);
      }
    }
    if (effect?.type === 'analog-signal-lab') {
      const keys = state.clipKeyframes.get(clip.id) ?? [];
      const valuePreview = imageOperatorValuePreview(request, clip, effect, keys, localTime);
      if (valuePreview) return valuePreview;
      if (binding.operator === 'image.frame' && request.port?.type === 'texture') return sourcePreview(request, clip, sourceTime);
      if (request.port?.type === 'texture') {
        const graph = effectOperatorGraph(effect);
        const target: AnalogSignalPreviewTarget = { effectId: effect.id, nodeId: binding.nodeId, portId: request.port.id, direction: request.port.direction };
        const producer = analogSignalPreviewProducerNode(graph, target);
        if (graph.nodes.find(value => value.id === producer)?.operator === 'image.frame') return sourcePreview(request, clip, sourceTime);
      }
      const preview = analogSignalNodePreview(request, effect); if (preview) return preview;
    }
  }
  const artifact = request.port?.metadata?.sourceArtifact;
  const operator = binding?.kind === 'effect-operator' || binding?.kind === 'scene-operator' ? binding.operator : '';
  if (artifacts && (artifact?.kind === 'scene-depth' || ['depth.calibrate', 'geometry.face', 'geometry.depth', 'geometry.merge-surface', 'collision.mesh', 'simulation.rope'].includes(operator))) {
    const effectId = artifact?.effectId ?? (binding?.kind === 'effect-operator' ? binding.effectId : undefined);
    const effect = clip.effects.find(value => value.id === effectId);
    if (!effect) return missing(msg('Effect unavailable'));
    let stage = artifact?.kind === 'scene-depth' || operator === 'depth.calibrate' ? 'depth' : operator === 'geometry.face' ? 'face' : operator === 'geometry.depth' ? 'depth-mesh' : operator === 'simulation.rope' ? 'cables' : 'surface';
    if (operator === 'collision.mesh' && binding?.kind === 'effect-operator') {
      const graph = effectOperatorGraph(effect), input = graphInputNodes(graph, binding.nodeId, 'geometry')[0];
      stage = input?.operator === 'geometry.face' ? 'face' : 'surface';
    }
    const scene = typeof effect.params.sceneData === 'string' ? effect.params.sceneData : '';
    const cable = typeof effect.params.bakedData === 'string' ? effect.params.bakedData : '';
    const data = scene || (stage === 'cables' ? cable : '');
    if (!data) return missing(msg('Not baked'));
    return artifacts.sample(`${clip.id}:${effect.id}:${scene ? 'scene' : 'cables'}`, data, scene ? 'scene' : 'cables', stage, localTime).then(result => ({
      ...base, status: result.drawing ? request.port?.metadata?.stale ? 'stale' : 'saved' : 'missing', label: result.label, drawing: result.drawing,
    }));
  }
  if (artifact?.kind === 'face-landmarks' || ['tracking.face', 'tracking.smooth', 'tracking.anchors'].includes(operator)) {
    let smoothing = 0;
    if (binding?.kind === 'effect-operator' && operator !== 'tracking.face') {
      const effect = clip.effects.find(value => value.id === binding.effectId);
      if (effect) {
        const graph = effectOperatorGraph(effect);
        let node = graph.nodes.find(value => value.id === binding.nodeId);
        if (node?.operator === 'tracking.anchors') node = graphInputNodes(graph, node.id, 'landmarks')[0];
        if (node?.operator === 'tracking.smooth') smoothing = Number(sampleOperatorParameter(node, 'strength', effect.params, effect.id, state.clipKeyframes.get(clip.id) ?? [], localTime));
      }
    }
    const frame = samplePreciseFace(landmarkRuntime.getSeries(faceTrackKey(clip.id)), sourceTime, smoothing);
    const face = frame?.faces[0];
    if (!face?.length) return missing(msg('No tracking at this time'));
    const points = operator === 'tracking.anchors'
      ? Object.values(FACE_CABLE_ANCHORS).map(anchor => {
        const found = anchor.indices.map(index => face[index]).filter(Boolean);
        return found.length ? [found.reduce((n, point) => n + point.x, 0) / found.length, found.reduce((n, point) => n + point.y, 0) / found.length] : [];
      }).flat() : face.flatMap(point => [point.x, point.y]);
    return { ...base, status: 'saved', label: operator === 'tracking.anchors' ? msg('Face anchors') : smoothing ? msg('Smoothed landmarks') : msg('Tracked landmarks'), drawing: { kind: 'points', dimensions: 2, points } };
  }
  if (request.port?.type === 'audio' || semantic === 'waveform') {
    const target = state.clips.find(value => value.id === request.port?.metadata?.targetClipId) ?? state.clips.find(value => value.id === clip.linkedClipId) ?? clip;
    const waveform = target.waveform;
    if (!waveform?.length) return missing(msg('Waveform not available'));
    const values = Array.from({ length: Math.min(160, waveform.length) }, (_, index) => waveform[Math.floor(index * waveform.length / Math.min(160, waveform.length))]);
    return { ...base, status: 'saved', label: msg('Waveform'), drawing: { kind: 'plot', values, cursor: localTime / Math.max(0.001, clip.duration) } };
  }
  if (binding?.kind === 'keyframe-node' || request.port?.metadata?.animationProperty) {
    const property = request.port?.metadata?.animationProperty as AnimatableProperty;
    if (!property) return missing(msg('No animation channel'));
    const keys = state.clipKeyframes.get(clip.id) ?? [];
    const values = Array.from({ length: 80 }, (_, index) => interpolateKeyframes(keys, property,
      clipLocalToKeyframeTime(clip, property, index / 79 * clip.duration, state.getSourceTimeForClip), 0));
    return { ...base, status: 'live', label: nodeValueText(interpolateKeyframes(keys, property, clipLocalToKeyframeTime(clip, property, localTime, state.getSourceTimeForClip), 0)),
      drawing: { kind: 'plot', values, cursor: localTime / Math.max(0.001, clip.duration), bipolar: true } };
  }
  if ((binding?.kind === 'clip-source' || operator === 'media.source' || operator === 'image.frame') && request.port?.type === 'texture' && !artifact && (!semantic || semantic === 'operator:image')) return sourcePreview(request, clip, sourceTime);
  // Models, splats and flocks have no picture of their own; their card shows the rendered shared scene.
  if (binding?.kind === 'clip-source' && request.port?.type === 'geometry' && !artifact) return renderedSourcePreview(request, clip);
  if (binding?.kind === 'scene-operator') return scenePreview(request, clip, localTime, sourceTime, artifacts);
  if (binding?.kind === 'scene-node' || binding?.kind === 'clip-transform' || binding?.kind === 'clip-stabilization') return sceneValuePreview(request, clip);
  if (binding?.kind === 'effect-operator' && operator === 'scene.transform') return sceneValuePreview(request, clip);
  if (binding?.kind === 'clip-mask-stack') return nodePreviewTextureTap.request(`mask:${clip.id}`, request);
  if (binding?.kind === 'clip-effect') {
    const index = clip.effects.findIndex(value => value.id === binding.effectId), effect = clip.effects[index];
    if (!effect) return missing(msg('Effect unavailable'));
    if (effect.type === 'face-cables' && effect.params.scene3D) return nodePreviewTextureTap.request(`scene:${clip.id}`, request);
    const upstream = effect.enabled ? effect : clip.effects.slice(0, index).findLast(value => value.enabled && !value.type.startsWith('audio-'));
    return nodePreviewTextureTap.request(upstream ? `effect:${upstream.id}` : `color:${clip.id}`, request);
  }
  if (binding?.kind === 'effect-operator' && ['render.cables', 'scene.output'].includes(operator)) {
    const effect = clip.effects.find(value => value.id === binding.effectId);
    return nodePreviewTextureTap.request(effect?.params.scene3D ? `scene:${clip.id}` : `effect:${binding.effectId}`, request);
  }
  if (binding?.kind === 'clip-color-correction' || binding?.kind === 'color-node') {
    if (request.port?.type === 'mask') return missing(msg('No key signal in the realtime color graph'));
    const input = binding.kind === 'color-node' && ['input', 'source'].includes(binding.nodeType);
    if (binding.kind === 'color-node' && !input && binding.nodeType !== 'output') {
      const version = clip.colorCorrection?.versions.find(value => value.id === binding.versionId);
      const ordered = version ? getOrderedRuntimeNodes(version).map(value => value.id) : [binding.nodeId];
      return nodePreviewTextureTap.request(`color-node:${clip.id}:${binding.nodeId}`, { ...request, colorNodeIds: ordered.slice(0, ordered.indexOf(binding.nodeId) + 1) });
    }
    return nodePreviewTextureTap.request(`${input ? 'color-input' : 'color'}:${clip.id}`, request);
  }
  if (binding?.kind === 'clip-output') return withoutPicturePreview(request, clip) ?? nodePreviewTextureTap.request(`output:${clip.id}`, request);
  if (binding?.kind === 'effect-operator') {
    if (operator === 'depth.estimate') return missing(msg('Raw depth is not retained after baking'));
    const effect = clip.effects.find(value => value.id === binding.effectId), spec = getEffectOperator(operator);
    const node = effect && effectOperatorGraph(effect).nodes.find(value => value.id === binding.nodeId);
    if (node && effect && spec?.parameters.length) {
      const keys = state.clipKeyframes.get(clip.id) ?? [];
      const sample = (name: string) => sampleOperatorParameter(node, name, effect.params, effect.id, keys, localTime);
      const value = operator === 'values.oscillator' ? Number(sample('offset')) + Number(sample('amplitude')) * Math.sin(localTime * 2 * Math.PI * Number(sample('frequency'))) : undefined;
      return { ...base, status: 'live', label: msg('Sampled values'), drawing: { kind: 'text', lines: [...(value === undefined ? [] : [t('Output: {value}', { value: value.toFixed(3) })]), ...spec.parameters.map(param => `${t(param.label)}: ${String(sample(param.id)).slice(0, 48)}`)].slice(0, 6) } };
    }
  }
  if (binding?.kind === 'clip-source' && request.port?.type === 'time') return { ...base, status: 'live', label: msg('Source time'), drawing: { kind: 'text', lines: [`${sourceTime.toFixed(3)} s`, t('Clip {time} s', { time: localTime.toFixed(3) })] } };
  if (request.port?.type === 'number' || request.port?.type === 'boolean' || request.port?.type === 'metadata' || !request.port) {
    return { ...base, status: 'live', label: msg('Values'), drawing: { kind: 'text', lines: Object.entries(request.node.params ?? {}).slice(0, 6).map(([key, value]) => `${key}: ${String(value).slice(0, 48)}`) } };
  }
  return missing(msg('Waiting for runtime output'));
}
