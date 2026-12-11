import { interpolateKeyframes } from '../../../../../utils/keyframeInterpolation';
import { cableArcLengths, canvasCableRoute, signalPosition } from './cableGeometry';
import { cableRoutePoint, traceCableRoute } from '../cableRoute';
import { branchMetrics } from '../cableBranches';
import { fitCanvasLabel, portTextRoom, wrapCanvasLabel } from './canvasTextLayout';
import type { CanvasBranch, CanvasCable, CanvasCurve, CanvasNode, CanvasScene, CanvasTheme, CanvasTransport, CanvasView, Rect } from './nodeCanvasTypes';
import { CARD_SPRITE_PAD } from './nodeCardSprites';
import { nodePopFrame } from './nodePopMotion';
import { queryCanvasCableCovers } from './cableOcclusion';
import { paintCanvasCables } from './paintCanvasCables';
import { recordPaintPhase } from './nodePaintProfile';
import { coveredCableOpacity } from '../edgeGroupOcclusion';
import { canvasTexts } from './canvasTexts';

export type DrawContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export function inView(rect: Rect, view: CanvasView, margin = 30): boolean {
  return (rect.x + rect.width) * view.zoom + view.panX >= -margin && rect.x * view.zoom + view.panX <= view.width + margin
    && (rect.y + rect.height) * view.zoom + view.panY >= -margin && rect.y * view.zoom + view.panY <= view.height + margin;
}
function cableVisible(cable: CanvasCable, view: CanvasView): boolean {
  return inView(canvasCableRoute(cable).bounds, view);
}
function begin(ctx: DrawContext, view: CanvasView) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(view.ratio * view.zoom, 0, 0, view.ratio * view.zoom, view.ratio * view.panX, view.ratio * view.panY);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.textBaseline = 'alphabetic';
}
function box(ctx: DrawContext, x: number, y: number, width: number, height: number, radius = 4) {
  ctx.beginPath(); ctx.roundRect(x, y, width, height, radius);
}
const PORT_LABEL_FONT = '500 9px system-ui, sans-serif', PORT_TYPE_FONT = '400 8px system-ui, sans-serif';
function text(ctx: DrawContext, value: string, x: number, y: number, max: number, color: string, size = 10, weight = 400, align: CanvasTextAlign = 'left') {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`; ctx.textAlign = align; ctx.fillStyle = color;
  ctx.fillText(fitCanvasLabel(ctx, value, max), x, y);
}
/** Cables keep their screen width near 100% zoom and thin out in far overviews. */
function cableScreenScale(zoom: number) { return Math.min(1, 0.4 + zoom * 1.2); }

function drawCable(ctx: DrawContext, cable: CanvasCable, zoom: number, opacity?: number) {
  const { from } = cable, { route, middle: { point: middle, angle } } = canvasCableRoute(cable);
  const appearance = cable.appearance ?? 1;
  ctx.strokeStyle = cable.color; ctx.globalAlpha = (opacity ?? (cable.highlighted ? 1 : 0.55)) * (cable.disappearing ? appearance : 1);
  ctx.lineWidth = (cable.highlighted ? 2 : 1.25) * cableScreenScale(zoom) / zoom;
  ctx.setLineDash(cable.draft ? [5 / zoom, 4 / zoom] : cable.baked ? [4 / zoom, 4 / zoom] : []);
  ctx.beginPath();
  if (!cable.disappearing && appearance < 1) {
    ctx.moveTo(from.x, from.y);
    const steps = Math.max(2, Math.ceil(appearance * 36));
    for (let index = 1; index <= steps; index++) {
      const point = cableRoutePoint(route, appearance * index / steps);
      ctx.lineTo(point.x, point.y);
    }
  } else traceCableRoute(ctx, route);
  ctx.stroke(); ctx.setLineDash([]);
  if (appearance < 1 && !cable.disappearing) { ctx.globalAlpha = 1; return; }
  ctx.save(); ctx.translate(middle.x, middle.y); ctx.rotate(angle); ctx.lineWidth = 1.3 * cableScreenScale(zoom) / zoom;
  ctx.beginPath(); ctx.moveTo(-3 / zoom, -3 / zoom); ctx.lineTo(0, 0); ctx.lineTo(-3 / zoom, 3 / zoom); ctx.stroke(); ctx.restore(); ctx.globalAlpha = 1;
}
function curveShape(curve: CanvasCurve) {
  return curve.compactBadge ? { x: curve.x + 5, y: curve.y + 23, width: 108, height: 22 }
    : { x: curve.x + 4, y: curve.y + 22, width: curve.width - 8, height: 36 };
}
function drawCurve(ctx: DrawContext, curve: CanvasCurve, theme: CanvasTheme) {
  if (curve.compactBadge) {
    ctx.fillStyle = theme.background; box(ctx, curve.x, curve.y, curve.width, curve.height); ctx.fill();
    text(ctx, '◇ Animation', curve.x + 5, curve.y + 13, 100, '#ac95e5', 9);
    text(ctx, `${curve.channels} curves`, curve.x + curve.width - 5, curve.y + 13, 60, theme.muted, 9, 400, 'right');
  } else text(ctx, `${curve.keys.length} keys · ${curve.sourceTime ? 'source' : 'clip'} time`, curve.x + curve.width, curve.y + 12, 110, theme.muted, 8, 400, 'right');
  const r = curveShape(curve);
  ctx.strokeStyle = theme.border; ctx.lineWidth = 0.5;
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(r.x, r.y + i * r.height / 2); ctx.lineTo(r.x + r.width, r.y + i * r.height / 2); ctx.stroke(); }
  ctx.beginPath(); curve.points.forEach((value, i) => { const x = r.x + i / (curve.points.length - 1) * r.width, y = r.y + (1 - value) * r.height; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
  ctx.strokeStyle = '#b698ee'; ctx.lineWidth = 1.5; ctx.stroke();
}

/** Static painting occurs only after edits, hover, selection, pan or resize. */
/** Worker-drawn group frames while a build-up animation owns the layout. */
function paintGroupFrames(ctx: DrawContext, scene: CanvasScene, view: CanvasView, theme: CanvasTheme) {
  for (const group of scene.groups) {
    if (!inView(group, view)) continue;
    box(ctx, group.x, group.y, group.width, group.height, 10);
    ctx.globalAlpha = 1; ctx.fillStyle = theme.background; ctx.fill();
    ctx.globalAlpha = 0.1; ctx.fillStyle = group.color; ctx.fill();
    ctx.globalAlpha = 0.6; ctx.strokeStyle = group.color; ctx.lineWidth = 1 / view.zoom; ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

export function paintBase(ctx: DrawContext, scene: CanvasScene, view: CanvasView, theme: CanvasTheme, drawGroups = false,
  cardSprite?: (node: CanvasNode) => CanvasImageSource | undefined,
  shapeSprite?: (key: string, bounds: Rect, paint: (ctx: OffscreenCanvasRenderingContext2D) => void) => { canvas: OffscreenCanvas; level: number } | undefined) {
  begin(ctx, view);
  if (drawGroups) paintGroupFrames(ctx, scene, view, theme);
  paintCanvasCables(ctx, scene.cables, view);
  const nodesStart = import.meta.env.DEV ? performance.now() : 0;
  let nodeCount = 0;
  const titleBoost = overviewTitleBoost(view.zoom);
  const titleCap = scene.uniformTitles && titleBoost > 1 ? uniformOverviewTitleSize(ctx, scene.nodes, titleBoost) : Infinity;
  for (const node of scene.nodes) {
    if (!inView(node, view)) continue;
    if (import.meta.env.DEV) nodeCount++;
    ctx.save(); ctx.translate(node.x, node.y);
    const appearance = node.appearance ?? 1;
    const pop = node.pop !== undefined ? nodePopFrame(node.pop) : undefined;
    if (pop) {
      if (pop.ringAlpha > 0) {
        const spread = pop.ringSpread;
        ctx.globalAlpha = pop.ringAlpha; ctx.strokeStyle = node.color; ctx.lineWidth = 1.5;
        box(ctx, -spread, -spread, node.width + spread * 2, node.height + spread * 2, 6 + spread * 0.5); ctx.stroke();
      }
      ctx.translate(node.width / 2, node.height / 2); ctx.scale(pop.scaleX, pop.scaleY); ctx.translate(-node.width / 2, -node.height / 2);
    } else if (appearance < 1) {
      const scale = node.disappearing ? 0.94 + appearance * 0.06 : 0.88 + appearance * 0.12;
      ctx.translate(node.width / 2, node.height / 2); ctx.scale(scale, scale); ctx.translate(-node.width / 2, -node.height / 2);
    }
    ctx.globalAlpha = (node.bypassed ? 0.72 : 1) * appearance;
    const sprite = cardSprite?.(node);
    if (sprite) {
      ctx.drawImage(sprite, -CARD_SPRITE_PAD, -CARD_SPRITE_PAD, node.width + CARD_SPRITE_PAD * 2, node.height + CARD_SPRITE_PAD * 2);
    } else drawNodeCard(ctx, node, theme);
    if (titleBoost > 1 && !node.laneRow) drawOverviewTitle(ctx, node, theme, titleBoost, titleCap);
    if (node.expandable && !node.laneRow) drawExpandChevron(ctx, theme);
    ctx.restore();
  }
  if (import.meta.env.DEV) recordPaintPhase('paint-nodes', performance.now() - nodesStart, nodeCount);
  // Long fan-out stubs first, so their backing stroke cannot cover shorter grips.
  for (const plug of scene.plugs.toReversed()) {
    if (!inView({ x: Math.min(plug.tip.x, plug.center.x) - 8, y: plug.center.y - 8, width: Math.abs(plug.tip.x - plug.center.x) + 16, height: 16 }, view)) continue;
    ctx.save(); ctx.translate(plug.center.x, plug.center.y); ctx.scale(plug.input ? -1 : 1, 1); ctx.globalAlpha = plug.ghost ? 0.5 : 1;
    const offset = Math.abs(plug.tip.x - plug.center.x);
    // Plugs repeat a handful of variants hundreds of times; blit a shared sprite.
    const bounds = { x: -9, y: -9, width: offset + 18, height: 18 };
    const sprite = shapeSprite?.(`plug|${plug.color}|${offset}|${plug.highlighted ? 1 : 0}|${theme.background}`, bounds,
      sprite => drawPlug(sprite, offset, plug.color, plug.highlighted, theme));
    if (sprite) ctx.drawImage(sprite.canvas, bounds.x, bounds.y, sprite.canvas.width / sprite.level, sprite.canvas.height / sprite.level);
    else drawPlug(ctx, offset, plug.color, plug.highlighted, theme);
    ctx.restore();
  }
  const { radius, grip } = branchMetrics(view.zoom);
  for (const branch of scene.branches ?? []) if (inView({ x: branch.x - radius, y: branch.y - radius, width: grip + radius * 2, height: radius * 2 }, view)) {
    drawBranchPoint(ctx, branch, theme, radius, grip, view.zoom);
  }
}

function drawBranchPoint(ctx: DrawContext, branch: CanvasBranch, theme: CanvasTheme, radius: number, grip: number, zoom: number) {
  const unit = Math.max(1, 1 / zoom), tab = { width: 4 * unit + 4, height: 3 * unit + 3 };
  ctx.globalAlpha = 1; ctx.lineWidth = 2 * unit; ctx.strokeStyle = branch.color;
  ctx.beginPath(); ctx.moveTo(branch.x + radius, branch.y); ctx.lineTo(branch.x + grip - tab.width / 2, branch.y); ctx.stroke();
  box(ctx, branch.x + grip - tab.width, branch.y - tab.height / 2, tab.width, tab.height, unit * 2); ctx.fillStyle = theme.background; ctx.fill(); ctx.lineWidth = unit; ctx.stroke();
  ctx.beginPath(); ctx.arc(branch.x, branch.y, radius - unit, 0, Math.PI * 2);
  ctx.fillStyle = branch.selected ? theme.accent : branch.color; ctx.fill();
  ctx.lineWidth = 2 * unit; ctx.strokeStyle = branch.selected ? theme.text : theme.background; ctx.stroke();
}

function paintHoveredEdge(ctx: DrawContext, scene: CanvasScene, edgeId: string, view: CanvasView, theme: CanvasTheme) {
  const cable = scene.cables.find(item => item.id === edgeId);
  if (cable) drawCable(ctx, { ...cable, highlighted: true, appearance: 1, disappearing: false }, view.zoom, 1);
  for (const plug of scene.plugs) if (plug.id === `${edgeId}:input` || plug.id === `${edgeId}:output`) {
    ctx.save(); ctx.translate(plug.center.x, plug.center.y); ctx.scale(plug.input ? -1 : 1, 1);
    drawPlug(ctx, Math.abs(plug.tip.x - plug.center.x), plug.color, true, theme); ctx.restore();
  }
}

function drawPlug(ctx: DrawContext, offset: number, color: string, highlighted: boolean, theme: CanvasTheme) {
  ctx.beginPath(); ctx.arc(0, 0, 6, -Math.PI / 2, Math.PI / 2); ctx.moveTo(6, 0); ctx.lineTo(offset, 0);
  ctx.strokeStyle = theme.background; ctx.lineWidth = 5; ctx.stroke(); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
  box(ctx, offset - 5, -3, 10, 6, 2); ctx.fillStyle = highlighted ? color : theme.background; ctx.fill(); ctx.lineWidth = 1; ctx.stroke();
}

/** The › of a folded group's card, where its DOM expand button sits (that button only exists
 * while the card is active), so every folded card shows that it opens. */
function drawExpandChevron(ctx: DrawContext, theme: CanvasTheme) {
  ctx.strokeStyle = theme.text; ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
  ctx.moveTo(13, 36.5); ctx.lineTo(18, 41); ctx.lineTo(13, 45.5); ctx.stroke();
}

/** Zoomed-out titles grow in graph space so they stay legible in overviews. */
export function overviewTitleBoost(zoom: number) { return Math.max(1, Math.min(4.4, 1.5 / zoom - 1)); }

/** The title size (graph units) most cards of `scene` are painted with at `zoom`; docs pictures check legibility with it. */
export function paintedTitleSize(ctx: DrawContext, scene: CanvasScene, zoom: number): number {
  const boost = overviewTitleBoost(zoom);
  if (boost <= 1) return CARD_TITLE_SIZE;
  const fits = scene.nodes.filter(node => !node.laneRow).map(node => fitOverviewTitle(ctx, node, boost).size).toSorted((a, b) => a - b);
  return fits.length ? fits[Math.floor((fits.length - 1) / 2)] : 13 * boost;
}

const OVERVIEW_TITLE_TOP = 30, OVERVIEW_LINE_HEIGHT = 1.12, CARD_TITLE_SIZE = 13;
/** Widest word per label at 1px bold, so overview repaints skip re-measuring. */
const widestWordRatio = new Map<string, number>();

/** One title size for a scene: the size at which at least half the cards' titles fit. Short
 * titles no longer outgrow the rest; the few long ones that need less keep their own fit. */
function uniformOverviewTitleSize(ctx: DrawContext, nodes: readonly CanvasNode[], boost: number): number {
  const fits = nodes.filter(node => !node.laneRow).map(node => fitOverviewTitle(ctx, node, boost).size).toSorted((a, b) => a - b);
  return fits.length ? fits[Math.floor((fits.length - 1) / 2)] : 13 * boost;
}

/** Replaces the sprite's text band with a bold title that wraps (up to three
 * lines) into the free space above the curve, symbol, and ports. */
function drawOverviewTitle(ctx: DrawContext, node: CanvasNode, theme: CanvasTheme, boost: number, cap = Infinity) {
  const { left, width, band, size, lines } = fitOverviewTitle(ctx, node, boost, cap);
  // The band spans the card: a folded group's title starts after its chevron slot, but the
  // description underneath begins at the card edge and must not show through ("Loc…").
  ctx.fillStyle = theme.card; ctx.fillRect(1, OVERVIEW_TITLE_TOP - 2, node.width - 2, band + 2);
  if (!lines) { text(ctx, node.label, left, OVERVIEW_TITLE_TOP + size * 0.9, width, theme.text, size, 700); return; }
  lines.forEach((line, index) => text(ctx, line, left, OVERVIEW_TITLE_TOP + size * (0.9 + index * OVERVIEW_LINE_HEIGHT), width, theme.text, size, 700));
}

function fitOverviewTitle(ctx: DrawContext, node: CanvasNode, boost: number, cap = Infinity) {
  const left = node.expandable ? 30 : 10, width = node.width - left - 10, target = Math.min(13 * boost, cap);
  const bottom = Math.min(node.height - 6, node.summarySegments?.y ?? Infinity, node.curve?.y ?? Infinity, node.mathSymbol ? node.mathSymbol.y - 26 : Infinity,
    ...node.ports.map(port => port.y - 8));
  const band = Math.max(20, bottom - OVERVIEW_TITLE_TOP);
  // Pick the line count that allows the largest font; shrink words that overflow.
  const font = (size: number) => `700 ${size}px system-ui, sans-serif`;
  const half = (size: number) => Math.floor(size * 2) / 2;
  let widest = widestWordRatio.get(node.label);
  if (widest === undefined) {
    ctx.font = font(100);
    widest = Math.max(1, ...node.label.split(/[\s_-]+/).filter(Boolean).map(word => ctx.measureText(word).width)) / 100;
    if (widestWordRatio.size > 2048) widestWordRatio.clear();
    widestWordRatio.set(node.label, widest);
  }
  let size = 13, lines: string[] | undefined;
  for (let count = 1; count <= 3; count++) {
    let fitted = half(Math.min(target, band / (count * OVERVIEW_LINE_HEIGHT), width / widest));
    let wrapped: string[] | undefined;
    while (fitted >= 13 && !(wrapped = (ctx.font = font(fitted), wrapCanvasLabel(ctx, node.label, width, count)))) fitted = half(fitted * 0.92);
    if (wrapped && fitted > size) { size = fitted; lines = wrapped; }
  }
  return { left, width, band, size, lines };
}

/** A complete card at the context's current origin; shared by direct paint and sprites. */
export function drawNodeCard(ctx: DrawContext, node: CanvasNode, theme: CanvasTheme) {
    if (node.laneRow) { drawLaneRow(ctx, node, node.laneRow, theme); return; }
    box(ctx, 0, 0, node.width, node.height, 6); ctx.fillStyle = theme.card; ctx.fill(); ctx.strokeStyle = node.selected ? theme.accent : theme.border;
    ctx.lineWidth = node.selected ? 2 : 1; ctx.stroke(); ctx.clip();
    ctx.fillStyle = node.color; ctx.fillRect(0, 0, node.width, 3);
    ctx.strokeStyle = theme.border; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, 27); ctx.lineTo(node.width, 27); ctx.stroke();
    text(ctx, node.kind.toUpperCase(), 8, 19, 95, theme.muted);
    text(ctx, node.runtime, node.width - 28, 19, 50, theme.muted, 9, 400, 'right');
    if (node.viewerEnabled !== undefined) text(ctx, '◉', node.width - 9, 19, 14, node.viewerEnabled ? theme.accent : theme.muted, 12, 400, 'right');
    if (node.bypassable) text(ctx, canvasTexts().bypass, node.width - 84, 19, 25, node.bypassed ? theme.accent : theme.muted, 9);
    text(ctx, node.label, node.expandable ? 30 : 10, 46, node.width - (node.expandable ? 40 : 20), theme.text, CARD_TITLE_SIZE, 600);
    text(ctx, node.description, 10, 63, node.width - 20, theme.muted, 10);
    let badgeX = node.summarySegments?.timeline ? 300 : 10;
    const badgeY = node.summarySegments?.timeline ? 33 : 83;
    for (const badge of node.badges) {
      const color = badge.tone === 'ready' ? '#75d6b0' : badge.tone === 'empty' ? '#e79687' : '#dbbe75';
      ctx.font = '9px system-ui'; const width = ctx.measureText(badge.label).width + 10;
      box(ctx, badgeX, badgeY, width, 16); ctx.strokeStyle = color; ctx.lineWidth = 0.6; ctx.stroke(); text(ctx, badge.label, badgeX + 5, badgeY + 11, width - 8, color, 9); badgeX += width + 4;
    }
    if (node.summaryBar) {
      const start = Math.max(0, Math.min(1, node.summaryBar.start)), end = Math.max(start, Math.min(1, node.summaryBar.end));
      ctx.fillStyle = theme.border; ctx.fillRect(10, 74, node.width - 20, 4);
      ctx.fillStyle = theme.accent; ctx.fillRect(10 + start * (node.width - 20), 74, Math.max(2, (end - start) * (node.width - 20)), 4);
    }
    if (node.summarySegments) drawSummarySegments(ctx, node.summarySegments, theme);
    if (node.curve) drawCurve(ctx, node.curve, theme);
    if (node.mathSymbol) text(ctx, node.mathSymbol.text, node.mathSymbol.x, node.mathSymbol.y, 64, theme.muted, 26, 500, 'center');
    for (const port of node.ports) {
      ctx.fillStyle = port.color; ctx.beginPath(); ctx.arc(port.x, port.y, 3.5, 0, Math.PI * 2); ctx.fill();
      if (port.highlighted) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(port.x, port.y, 5, 0, Math.PI * 2); ctx.stroke(); }
      const x = port.x + (port.input ? 9 : -9), align = port.input ? 'left' : 'right';
      text(ctx, port.label, x, port.y + 1, portTextRoom(ctx, PORT_LABEL_FONT, node.width, node.ports, port, 'label'), theme.text, 9, 500, align);
      text(ctx, port.type, x, port.y + 12, portTextRoom(ctx, PORT_TYPE_FONT, node.width, node.ports, port, 'type'), port.color, 8, 400, align);
    }
}

const LANE_TONES: Record<string, string> = { video: '#55a6c4', audio: '#5fb37e', transition: '#c98f3c' };
/** Collapsed clip lane: chevron slot, index chip, clip title and 'source ▸ range ▸ effects ▸ target'. */
function drawLaneRow(ctx: DrawContext, node: CanvasNode, row: NonNullable<CanvasNode['laneRow']>, theme: CanvasTheme) {
  const tone = LANE_TONES[row.tone] ?? node.color, middle = node.height / 2;
  box(ctx, 0, 0, node.width, node.height, 6); ctx.fillStyle = theme.card; ctx.fill();
  ctx.strokeStyle = node.selected ? theme.accent : theme.border; ctx.lineWidth = node.selected ? 2 : 1; ctx.stroke(); ctx.clip();
  ctx.fillStyle = tone; ctx.fillRect(0, 0, 3, node.height);
  if (node.expandable) {
    ctx.strokeStyle = theme.muted; ctx.lineWidth = 1.6; ctx.beginPath();
    ctx.moveTo(12, middle - 5); ctx.lineTo(17, middle); ctx.lineTo(12, middle + 5); ctx.stroke();
  }
  box(ctx, 30, middle - 10, 26, 20, 4); ctx.fillStyle = tone; ctx.fill();
  text(ctx, row.index, 43, middle + 4, 24, '#ffffff', 11, 600, 'center');
  text(ctx, row.title, 66, middle + 4, 180, theme.text, 12, 600);
  text(ctx, row.text, 256, middle + 4, node.width - 266, theme.muted, 11);
}

export interface CurveActivity { playhead: number; values: number[]; until: number }
/** Signal dots grow with zoom, within a readable screen range. */
const signalScreenRadius = (zoom: number) => Math.max(1.4, Math.min(5, 2.6 * Math.sqrt(zoom)));
/** Each dot fades and shrinks near both cable ends, so wrapping to the start never pops. */
const signalEnvelope = (fraction: number) => {
  const edge = Math.min(1, fraction / 0.12, (1 - fraction) / 0.12);
  return edge * edge * (3 - 2 * edge);
};
export function paintOverlay(ctx: DrawContext, scene: CanvasScene, view: CanvasView, theme: CanvasTheme, transport: CanvasTransport, now: number, activity: Map<string, CurveActivity>, flowSeconds = 0,
  hoveredEdgeId: string | null = null, flowLevel = transport.active ? 1 : 0) {
  begin(ctx, view);
  if (hoveredEdgeId) paintHoveredEdge(ctx, scene, hoveredEdgeId, view, theme);
  if (!transport.visible) return;
  const radius = signalScreenRadius(view.zoom) / view.zoom;
  if (flowLevel > 0 && !transport.reducedMotion) scene.cables.forEach((cable, i) => {
    if (cable.draft || cable.baked || !cableVisible(cable, view)) return;
    const duration = Math.max(1300, Math.min(3600, cableArcLengths(cable).length * view.zoom / 140 * 1000));
    for (let point = 0; point < 2; point++) {
      const fraction = (flowSeconds * 1000 / duration + i * 0.61803398875 + point / 2) % 1;
      const envelope = signalEnvelope(fraction);
      if (envelope <= 0) continue;
      const p = signalPosition(cable, fraction);
      if (!inView({ ...p, width: 0, height: 0 }, view)) continue;
      const depth = queryCanvasCableCovers(cable, { ...p, width: 0, height: 0 }).length;
      ctx.globalAlpha = flowLevel * envelope * (depth ? coveredCableOpacity(depth) : 1);
      ctx.fillStyle = cable.color; ctx.beginPath();
      ctx.arc(p.x, p.y, radius * (0.35 + 0.65 * envelope) * (0.6 + 0.4 * flowLevel), 0, Math.PI * 2); ctx.fill();
    }
  });
  ctx.globalAlpha = 1;
  for (const node of scene.nodes) {
    const curve = node.curve;
    if (!curve || !inView(node, view)) continue;
    const local = Math.max(0, Math.min(curve.duration, transport.playhead - curve.start));
    const time = curve.sourceTime ? transport.sourceTimes[curve.clipId] ?? local : local;
    const value = interpolateKeyframes(curve.keys, curve.property, time, curve.value);
    const r = curveShape(curve), x = r.x + local / Math.max(0.001, curve.duration) * r.width;
    ctx.save(); ctx.translate(node.x, node.y); ctx.globalAlpha = node.bypassed ? 0.72 : 1;
    if (curve.compactBadge) {
      let previous = activity.get(node.id);
      if (!previous || previous.playhead !== transport.playhead) {
        const values = curve.activityKeys.map(channel => interpolateKeyframes(channel.keys, channel.property,
          channel.sourceTime ? transport.sourceTimes[curve.clipId] ?? local : local, 0));
        const changed = previous && values.some((v, i) => Math.abs(v - previous!.values[i]) > 1e-6);
        previous = { playhead: transport.playhead, values, until: changed ? now + 180 : previous?.until ?? 0 };
        activity.set(node.id, previous);
      }
      if (transport.active && now < previous.until) {
        box(ctx, curve.x, curve.y, curve.width, curve.height); ctx.strokeStyle = '#ae90dc'; ctx.lineWidth = 1.5; ctx.stroke();
      }
    }
    ctx.strokeStyle = theme.accent; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, r.y - 3); ctx.lineTo(x, r.y + r.height + 3); ctx.stroke();
    text(ctx, String(Number(value.toFixed(3))), curve.compactBadge ? curve.x + curve.width - 5 : curve.x, curve.y + (curve.compactBadge ? 39 : 13),
      curve.compactBadge ? 42 : 55, '#ac95e5', curve.compactBadge ? 11 : 15, 600, curve.compactBadge ? 'right' : 'left'); ctx.restore();
  }
}

/** Shared worker and dense DOM-fallback segment pixels. Geometry remains exact timeline time. */
export function drawSummarySegments(ctx: DrawContext, bar: NonNullable<CanvasNode['summarySegments']>, theme: CanvasTheme) {
  ctx.fillStyle = theme.background; box(ctx, bar.x, bar.y, bar.width, bar.timeline ? bar.height : bar.lanes * 22 - 2, 2); ctx.fill();
  for (const segment of bar.segments) {
    // Timeline strips read like the timeline: clips are solid blocks, not border-colored hairlines.
    ctx.fillStyle = segment.transitionId ? '#c59a55' : segment.highlighted ? '#3f8aa0' : bar.timeline ? '#2e5566' : theme.border;
    box(ctx, segment.x, segment.y, Math.max(1, segment.width - (bar.timeline ? 1 : 0)), segment.height, 2); ctx.fill();
    if (segment.selected) { ctx.strokeStyle = theme.accent; ctx.lineWidth = 2; ctx.stroke(); }
    ctx.fillStyle = theme.accent;
    if (!bar.timeline) ctx.fillRect(segment.rangeX, segment.y + 15, Math.min(segment.rangeWidth, bar.x + bar.width - segment.rangeX), 3);
    if (segment.transitionId || (bar.timeline && segment.compact)) continue;
    text(ctx, String(segment.index + 1), segment.x + segment.width / 2, segment.y + (bar.timeline ? 19 : 11), segment.width - 2, theme.text, bar.timeline ? 20 : 9, 500, 'center');
    if (bar.timeline && segment.width >= 50 && segment.badges?.length) {
      const labels = segment.badges.filter(label => label !== 'Trim').map(label => label === 'Linked audio' ? 'AV' : label.startsWith('Speed') ? 'S' : label === 'Reverse' ? 'R' : label === 'Correction' ? 'C' : label === 'Rule' ? 'Rule' : label);
      text(ctx, labels.join(' / '), segment.x + 3, segment.y + 30, segment.width - 6, theme.text, 9);
    }
  }
}
