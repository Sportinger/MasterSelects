import { startNodeMeasure, endNodeMeasure } from '../../../../../services/nodeGraph/unified/nodeGraphPerformance';
import type { NodeCableStyle, NodeGraph, NodeGraphNode } from '../../../../../types/nodeGraph';
import type { AnimatableProperty } from '../../../../../types/animationProperties';
import type { Keyframe } from '../../../../../types/keyframes';
import type { TimelineClip } from '../../../../../types/timeline';
import { describeNodePort } from '../../../../../services/nodeGraph/nodePortPresentation';
import { keyframeNodeParameters } from '../../../../../services/nodeGraph/keyframeNodeParameters';
import { clipLocalToKeyframeTime, getKeyframeTimeBasis, type SourceOffsetResolver } from '../../../../../services/flock/time/flockKeyframeTime';
import { interpolateKeyframes } from '../../../../../utils/keyframeInterpolation';
import { keyframesForProperty } from '../../../../../utils/keyframePropertyIndex';
import { getNodeBadges, getNodeHeight, getNodePortStartY, getNodeSummarySegments, getPortCenter, isNodeBypassable, isNodeBypassed, getNodeWidth, type ConnectionDraft, type NodeBounds } from '../canvasGeometry';
import { nodeGroupBounds } from '../groupBounds';
import type { ConnectionPlug } from '../connectionPlugs';
import type { RoutedCable } from '../cableBranches';
import type { HoveredNodePort } from '../useNodePortHover';
import type { CanvasBranch, CanvasCurve, CanvasScene } from './nodeCanvasTypes';
import { makeCanvasCable } from './cableGeometry';
import { inlineNumericPorts, isNumericValueNode, previewRect } from '../../previews/previewGeometry';
import { previewOutput } from '../../../../../services/nodePreview/previewTypes';
import { createCanvasCableOcclusion } from './cableOcclusion';
import type { CanvasTexts } from './canvasTexts';
import { plural, t } from '../../../../../i18n';
import { nodeKindLabel, nodeRuntimeLabel, nodeText } from '../../nodeText';

const COLORS: Record<string, string> = { source: '#54be8e', transform: '#5299eb', motion: '#5299eb', color: '#e0c24a', mask: '#be6fd5', effect: '#de8452', custom: '#5cbed6', analysis: '#70f6dc', output: '#97a9be' };
const EMPTY: Keyframe[] = [];
// The worker paints these; it has no chosen language, so the scene carries them translated.
const TEXTS: CanvasTexts = { bypass: t('Byp'), values: t('Values'), waitingForPreview: t('Waiting for preview'),
  textureTint: t('Texture × tint'), solidColor: t('Solid color') };
interface Options {
  graph: NodeGraph; nodes: NodeGraphNode[]; plugs: ConnectionPlug[];
  groupFrameNodes?: NodeGraphNode[];
  groupBounds?: ReadonlyMap<string, NodeBounds>;
  selectedNodeId: string | null; selection: Set<string>; selectedEdgeId: string | null; hoveredEdgeId: string | null;
  hoveredPort: HoveredNodePort | null; draft: ConnectionDraft | null;
  clips: TimelineClip[]; keyframes: Map<string, Keyframe[]>; sourceTime: SourceOffsetResolver;
  canBypass?: boolean;
  glideMs?: number;
  cableStyle?: NodeCableStyle;
  /** Routed cables, including branch trunks; without them every connection runs grip to grip. */
  cables?: RoutedCable[];
  /** Top-level branch per edge: its connections share one output grip. */
  edgeRoots?: ReadonlyMap<string, string>;
  branches?: CanvasBranch[];
}

// Curves depend on clip/keyframe edits, not pan, hover, selection or playback.
const curveCache = new WeakMap<TimelineClip, Map<string, { keys: Keyframe[]; resolver: SourceOffsetResolver; curve: CanvasCurve }>>();
function curveFor(node: NodeGraphNode, options: Options): CanvasCurve | undefined {
  const badge = !!node.animation?.channels.length;
  const property = (badge ? node.animation!.channels[0].property : node.outputs[0]?.metadata?.animationProperty) as AnimatableProperty | undefined;
  if (!badge && node.binding?.kind !== 'keyframe-node') return;
  const clip = options.clips.find(c => c.id === (badge ? node.animation!.clipId : node.params?.targetClipId));
  if (!clip || !property) return;
  const keys = options.keyframes.get(clip.id) ?? EMPTY;
  let cache = curveCache.get(clip);
  if (!cache) { cache = new Map(); curveCache.set(clip, cache); }
  const cacheKey = `${badge}:${property}:${getNodePortStartY(node)}:${node.animation?.channels.length ?? 0}`;
  const cached = cache.get(cacheKey);
  if (cached?.keys === keys && cached.resolver === options.sourceTime) return cached.curve;
  const value = keyframeNodeParameters(clip).find(p => p.property === property)?.value ?? 0;
  const points = Array.from({ length: 81 }, (_, i) => interpolateKeyframes(keys, property,
    clipLocalToKeyframeTime(clip, property, i / 80 * clip.duration, options.sourceTime), value));
  const min = Math.min(...points), span = Math.max(...points) - min || 1;
  const curve: CanvasCurve = { x: 12, y: badge ? getNodePortStartY(node) - 78 : 86, width: 160, height: badge ? 52 : 70,
    clipId: clip.id, start: clip.startTime, duration: clip.duration, property, sourceTime: getKeyframeTimeBasis(property) === 'source',
    keys: [...keyframesForProperty(keys, property)], value, points: points.map(v => (v - min) / span),
    compactBadge: badge, channels: node.animation?.channels.length ?? 1,
    activityKeys: node.animation?.channels.map(channel => ({ property: channel.property, keys: [...keyframesForProperty(keys, channel.property)],
      sourceTime: getKeyframeTimeBasis(channel.property) === 'source' })) ?? [] };
  cache.set(cacheKey, { keys, resolver: options.sourceTime, curve });
  return curve;
}

export function buildCanvasScene(options: Options): CanvasScene {
  const measurement = import.meta.env.DEV ? startNodeMeasure('scene-build') : undefined;
  try {
  const { graph, nodes, plugs, draft, hoveredPort } = options;
  const nodesById = new Map(nodes.map(node => [node.id, node]));
  const collapsedProxies = new Set(graph.groups?.filter(group => group.collapsed).map(group => group.proxyId));
  const bounds = options.groupBounds ?? nodeGroupBounds(graph, options.groupFrameNodes ?? nodes);
  const occlusions = createCanvasCableOcclusion(graph, bounds);
  const scene: CanvasScene = { graphId: graph.id, nodes: [], cables: [], groups: [], plugs: [], ...(options.glideMs ? { glideMs: options.glideMs } : {}),
    ...(graph.overviewTitles === 'uniform' ? { uniformTitles: true } : {}), texts: TEXTS };
  for (const group of graph.groups ?? []) {
    if (group.collapsed) continue;
    const b = bounds.get(group.id);
    if (b) scene.groups.push({ id: group.id, nodeIds: group.nodeIds, x: b.left, y: b.top, width: b.right - b.left, height: b.bottom - b.top,
      label: nodeText(group.label), color: group.color ?? '#5cbed6', collapsed: !!group.collapsed,
      count: group.collapsed && group.bypassNodeId ? '' : plural(group.nodeIds.length, '{count} nodes', '{count} nodes'),
      bypassable: !!group.bypassNodeId, bypassed: group.bypassed ?? (nodesById.get(group.bypassNodeId ?? '')?.params?.enabled === false) });
  }
  scene.nodes = nodes.map(node => ({ id: node.id, x: node.layout.x, y: node.layout.y, width: getNodeWidth(node), height: getNodeHeight(node),
    label: nodeText(node.label), description: inlineNumericPorts(node) ? '' : (node.description === undefined ? t('Built-in processing node') : nodeText(node.description)), kind: typeof node.params?.categoryLabel === 'string' ? t(node.params.categoryLabel) : nodeKindLabel(node.kind),
    runtime: nodeRuntimeLabel(node.runtime), color: node.operatorId?.startsWith('values.') ? '#eeeeee' : COLORS[node.kind] ?? '#5cbed6', selected: node.id === options.selectedNodeId || options.selection.has(node.id),
    valueBesideOutput: isNumericValueNode(node),
    expandable: collapsedProxies.has(node.id),
    ...(node.summary?.laneRow ? { laneRow: { index: node.summary.laneRow.index, title: node.summary.laneRow.title,
      text: node.summary.laneRow.text, tone: node.summary.laneRow.tone } } : {}),
    viewerEnabled: node.preview?.requested,
    mathSymbol: inlineNumericPorts(node) ? { text: String(node.params?.mathSymbol ?? ''), x: 50, y: getNodePortStartY(node) + (node.inputs.length ? 56 : 8) + 22 } : undefined,
    preview: node.preview?.enabled ? { ...previewRect(getNodeHeight(node), node), key: node.preview.key, label: t(previewOutput(node, node.preview.portId)?.label ?? 'Values'), text: inlineNumericPorts(node) } : undefined,
    bypassed: isNodeBypassed(node), bypassable: !!options.canBypass && isNodeBypassable(node), badges: getNodeBadges(node), summaryBar: node.summary?.bar,
    summarySegments: getNodeSummarySegments(node), curve: curveFor(node, options),
    ports: [...node.inputs, ...node.outputs].map(port => {
      const info = describeNodePort(port), center = getPortCenter(node, port.id, port.direction)!;
      return { id: port.id, x: center.x - node.layout.x, y: center.y - node.layout.y, label: isNumericValueNode(node) ? '' : nodeText(port.label), type: inlineNumericPorts(node) ? '' : t(info.typeLabel), color: info.color, input: port.direction === 'input',
        highlighted: hoveredPort?.node.id === node.id && hoveredPort.port.id === port.id && hoveredPort.port.direction === port.direction };
    }) }));
  const pairs = new Map<string, { input?: ConnectionPlug; output?: ConnectionPlug }>(), sharedGrips = new Set<string>();
  for (const plug of plugs) {
    const pair = pairs.get(plug.edge.id) ?? {};
    pair[plug.port.direction] = plug; pairs.set(plug.edge.id, pair);
    if (draft?.reconnectEdgeId === plug.edge.id && draft.moved && draft.direction !== plug.port.direction) continue;
    // Connections through one branch point draw a single output grip.
    const root = plug.port.direction === 'output' ? options.edgeRoots?.get(plug.edge.id) : undefined;
    if (root !== undefined) { if (sharedGrips.has(root)) continue; sharedGrips.add(root); }
    scene.plugs.push({ id: `${plug.edge.id}:${plug.port.direction}`, nodeId: plug.node.id, center: plug.center, tip: plug.tip, input: plug.port.direction === 'input', color: describeNodePort(plug.port).color,
      highlighted: plug.edge.id === options.selectedEdgeId || plug.edge.id === options.hoveredEdgeId });
  }
  const routed: RoutedCable[] = options.cables ?? [...pairs].flatMap(([id, { output, input }]) => output && input
    ? [{ id, edge: output.edge, output, from: output.tip, to: input.tip, fromNode: output.edge.fromNodeId, toNode: output.edge.toNodeId }] : []);
  for (const cable of routed) {
    if (draft?.moved && draft.reconnectEdgeId === cable.id) continue;
    const highlighted = cable.id === options.selectedEdgeId || cable.id === options.hoveredEdgeId;
    const painted = { ...makeCanvasCable(cable.from, cable.to, describeNodePort(cable.output.port).color, highlighted, false, options.cableStyle), id: cable.id,
      fromNode: cable.fromNode, toNode: cable.toNode, fromBranch: cable.fromBranch, toBranch: cable.toBranch, ...(cable.via ? { via: [...cable.via] } : {}),
      baked: cable.edge?.readOnly };
    scene.cables.push({ ...painted, occlusionPool: cable.edge ? occlusions(cable.edge) : undefined });
  }
  if (options.branches?.length) scene.branches = options.branches;
  const preview = (nodeId: string, portId: string, direction: 'input' | 'output', ghost = false) => {
    const node = nodes.find(n => n.id === nodeId), port = (direction === 'input' ? node?.inputs : node?.outputs)?.find(p => p.id === portId);
    if (!node || !port) return null;
    const center = getPortCenter(node, portId, direction)!;
    const tip = { x: center.x + (direction === 'input' ? -24 : 24), y: center.y };
    scene.plugs.push({ center, tip, input: direction === 'input', color: describeNodePort(port).color, highlighted: true, ghost });
    return tip;
  };
  if (draft && (!draft.reconnectEdgeId || draft.moved)) {
    const pair = draft.reconnectEdgeId ? pairs.get(draft.reconnectEdgeId) : undefined;
    const start = draft.branchId ? draft.start : pair?.[draft.direction]?.tip ?? preview(draft.nodeId, draft.portId, draft.direction);
    const end = draft.target ? preview(draft.target.nodeId, draft.target.portId, draft.target.direction, true)
      : { x: draft.end.x + (draft.direction === 'output' ? -21 : 21), y: draft.end.y };
    const node = nodes.find(n => n.id === draft.nodeId), port = (draft.direction === 'input' ? node?.inputs : node?.outputs)?.find(p => p.id === draft.portId);
    const color = port ? describeNodePort(port).color : '#afbdd0';
    if (start && end) scene.cables.push(makeCanvasCable(draft.direction === 'output' ? start : end, draft.direction === 'output' ? end : start, color, true, true, options.cableStyle));
    if (!draft.target && end) scene.plugs.push({ center: draft.end, tip: end, input: draft.direction === 'output', color, highlighted: true });
  }
  return scene;
  } finally { if (import.meta.env.DEV) endNodeMeasure('scene-build', measurement); }
}
