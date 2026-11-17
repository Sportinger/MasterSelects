import { useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import { renderHostPort } from '../../../services/render/renderHostPort';
import { clearLiveColorPreview, getLiveColorPreview, setLiveColorPreview, subscribeLiveColorPreview } from '../../../services/colorGrades/liveColorPreview';
import { useTimelineStore } from '../../../stores/timeline';
import { startBatch, endBatch } from '../../../stores/historyStore';
import { ensureColorCorrectionState, getActiveColorVersion, getEditableColorNodes, setColorNodeParamValue, type ColorCorrectionState } from '../../../types/colorCorrection';
import { projectLayerUvToCanvas, unprojectCanvasToLayerUv } from '../editModeOverlayMath';
import { getClipProjectionParams } from '../maskOverlay/maskOverlayProjectionPlans';
import { useClipSourceSize } from '../maskOverlay/useClipSourceSize';
import { useColorWindowTarget } from './colorWindowTarget';
import {
  colorWindowOutline,
  dragColorWindow,
  hasColorWindow,
  nodesSharingWindow,
  readColorWindow,
  type ColorWindowDragMode,
  type UvPoint,
} from './colorWindowGeometry';
import './ColorWindowOverlay.css';

interface ColorWindowOverlayProps {
  canvasWidth: number;
  canvasHeight: number;
}

/**
 * Shows the window of the selected correction node (Color tab) as an outline in the preview: solid at
 * the edge, dashed where the soft edge starts and ends. Drag inside to move it, the right and bottom
 * handles to resize. Nodes with the same window (an inside/outside pair) move together.
 */
export function ColorWindowOverlay({ canvasWidth, canvasHeight }: ColorWindowOverlayProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const clipId = useColorWindowTarget(state => state.clipId);
  const clip = useTimelineStore(state => clipId ? state.clips.find(candidate => candidate.id === clipId) : undefined);
  const layers = useTimelineStore(state => state.layers);
  const playheadPosition = useTimelineStore(state => state.playheadPosition);
  const getInterpolatedTransform = useTimelineStore(state => state.getInterpolatedTransform);
  const updateColorCorrection = useTimelineStore(state => state.updateColorCorrection);

  // During a drag the outline follows the live grade, which reaches the store only on release.
  const liveColor = useSyncExternalStore(subscribeLiveColorPreview, () => (clipId ? getLiveColorPreview(clipId) : undefined), () => undefined);
  const colorSource = liveColor ?? clip?.colorCorrection;
  const colorState = colorSource ? ensureColorCorrectionState(colorSource) : null;
  const version = colorState ? getActiveColorVersion(colorState) : undefined;
  const editable = colorState ? getEditableColorNodes(colorState) : [];
  const node = editable.find(candidate => candidate.id === colorState?.ui.selectedNodeId) ?? editable[0];
  const window = node ? readColorWindow(node) : null;

  const sourceSize = useClipSourceSize(clip);
  const projection = useMemo(() => {
    if (!clip) return null;
    return getClipProjectionParams({
      layer: layers.find(candidate => candidate?.sourceClipId === clip.id) ?? undefined,
      transform: getInterpolatedTransform(clip.id, playheadPosition - clip.startTime),
      canvasWidth, canvasHeight, sourceSize,
    });
  }, [canvasHeight, canvasWidth, clip, getInterpolatedTransform, layers, playheadPosition, sourceSize]);

  const toCanvas = useCallback((uv: UvPoint) => projection ? projectLayerUvToCanvas(uv, projection) : { x: uv.x * canvasWidth, y: uv.y * canvasHeight }, [canvasHeight, canvasWidth, projection]);
  const pointerToUv = useCallback((clientX: number, clientY: number): UvPoint | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const point = { x: ((clientX - rect.left) / rect.width) * canvasWidth, y: ((clientY - rect.top) / rect.height) * canvasHeight };
    return projection ? unprojectCanvasToLayerUv(point, projection) : { x: point.x / canvasWidth, y: point.y / canvasHeight };
  }, [canvasHeight, canvasWidth, projection]);

  const startDrag = useCallback((mode: ColorWindowDragMode, event: React.PointerEvent) => {
    if (!clip || !version || !node || !window) return;
    const start = pointerToUv(event.clientX, event.clientY);
    if (!start) return;
    event.preventDefault();
    event.stopPropagation();
    const linked = nodesSharingWindow(version.nodes, window);
    const targets = linked.length > 0 ? linked : [node];
    // The open batch marks the gesture (draft preview resolution); the store changes only on release.
    const batch = startBatch('Move color window');
    const base = ensureColorCorrectionState(clip.colorCorrection);
    const applyPatch = (state: ColorCorrectionState, patch: Record<string, number>) => targets.reduce(
      (current, target) => Object.entries(patch).reduce(
        (next, [key, value]) => setColorNodeParamValue(next, version.id, target.id, key, value), current),
      state);
    // While dragging, the renderer gets the live grade once per frame: no timeline rebuild, no
    // repository write and no copy to the other clips of the camera or label group (2026-11-17).
    let latest: Record<string, number> | null = null;
    let frame: number | null = null;
    const showLive = () => {
      frame = null;
      if (!latest) return;
      setLiveColorPreview(clip.id, applyPatch(base, latest));
      renderHostPort.requestNewFrameRender();
    };
    const onMove = (move: PointerEvent) => {
      const current = pointerToUv(move.clientX, move.clientY);
      if (!current) return;
      latest = dragColorWindow(window, mode, start, current) as Record<string, number>;
      if (frame === null) frame = requestAnimationFrame(showLive);
    };
    const onUp = () => {
      globalThis.removeEventListener('pointermove', onMove);
      globalThis.removeEventListener('pointerup', onUp);
      if (frame !== null) cancelAnimationFrame(frame);
      const patch = latest;
      // Inside the open batch this lands in the live grade; ending the batch writes it to the project.
      if (patch) updateColorCorrection(clip.id, current => applyPatch(current, patch));
      else clearLiveColorPreview(clip.id);
      if (batch.opened) endBatch();
      else clearLiveColorPreview(clip.id);
    };
    globalThis.addEventListener('pointermove', onMove);
    globalThis.addEventListener('pointerup', onUp);
  }, [clip, node, pointerToUv, updateColorCorrection, version, window]);

  // The label flips which side of the window the node corrects.
  const invert = useCallback(() => {
    if (!clip || !version || !node || !window) return;
    const batch = startBatch('Invert color window');
    updateColorCorrection(clip.id, current => setColorNodeParamValue(current, version.id, node.id, 'windowOutside', window.windowOutside >= 0.5 ? 0 : 1));
    if (batch.opened) endBatch();
  }, [clip, node, updateColorCorrection, version, window]);

  if (!clip || !node || !window || !hasColorWindow(window)) return null;
  const path = (scale: number) => colorWindowOutline(window, scale).map(toCanvas).map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') + ' Z';
  const softness = Math.min(Math.max(window.windowSoftness, 0), 1);
  const widthHandle = toCanvas({ x: window.windowX + window.windowWidth / 2, y: window.windowY });
  const heightHandle = toCanvas({ x: window.windowX, y: window.windowY + window.windowHeight / 2 });
  const center = toCanvas({ x: window.windowX, y: window.windowY });
  const handleRadius = Math.max(canvasWidth, canvasHeight) * 0.006;
  return (
    <svg ref={svgRef} className="color-window-overlay" viewBox={`0 0 ${canvasWidth} ${canvasHeight}`} preserveAspectRatio="none" aria-label="Color window">
      {softness > 0.0001 && <path className="color-window-soft" d={path(1 - softness)} />}
      {softness > 0.0001 && <path className="color-window-soft" d={path(1 + softness)} />}
      <path className="color-window-edge" d={path(1)} onPointerDown={event => startDrag('move', event)} />
      <circle className="color-window-center" cx={center.x} cy={center.y} r={handleRadius} onPointerDown={event => startDrag('move', event)} />
      <circle className="color-window-handle" cx={widthHandle.x} cy={widthHandle.y} r={handleRadius} onPointerDown={event => startDrag('width', event)} />
      <circle className="color-window-handle" cx={heightHandle.x} cy={heightHandle.y} r={handleRadius} onPointerDown={event => startDrag('height', event)} />
      <text
        className="color-window-label"
        x={center.x}
        y={center.y - handleRadius * 2.5}
        role="button"
        tabIndex={0}
        aria-label="Invert window"
        onPointerDown={event => event.stopPropagation()}
        onPointerUp={event => (event.currentTarget as SVGElement).blur()}
        onClick={invert}
        onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); invert(); } }}
      >
        {window.windowOutside >= 0.5 ? 'corrects outside' : 'corrects inside'} ⇄ invert
      </text>
    </svg>
  );
}
