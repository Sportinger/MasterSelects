// Individual preview slot for the Multi Preview panel
// Stripped-down canvas that renders a single composition independently

import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useEngineStore } from '../../stores/engineStore';
import { useMediaStore } from '../../stores/mediaStore';
import { isUserVisibleComposition } from '../../stores/mediaStore/compositionVisibility';
import { useRenderTargetStore } from '../../stores/renderTargetStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { renderScheduler } from '../../services/renderScheduler';
import { renderHostPort } from '../../services/render/renderHostPort';
import { currentDevicePixelRatio, resolvePreviewCanvasBacking } from './previewCanvasBacking';
import { t } from '../../i18n';

interface MultiPreviewSlotProps {
  panelId: string;
  slotIndex: number;
  compositionId: string | null;
  showTransparencyGrid: boolean;
  onCompositionChange: (compositionId: string | null) => void;
  highlighted?: boolean;
  // Auto-distribute mode: render the Nth layer of a composition
  autoSource?: { compositionId: string; layerIndex: number } | null;
  // Multicam cut mode: render camera N of the active composition (live even where it is cut out)
  multicamAngle?: { compositionId: string; angleIndex: number; label: string } | null;
  // This camera is on air at the playhead (red frame)
  onAir?: boolean;
  // Touch tap on a multicam camera (cut to it); mouse and pen keep the keyboard 1..n workflow.
  onAngleTap?: (angleIndex: number) => void;
  // Phone skin: every tile is labelled with its number and source name (no hover there).
  phoneSkin?: boolean;
}

const TAP_MOVE_TOLERANCE_PX = 10;

export function MultiPreviewSlot({
  panelId,
  slotIndex,
  compositionId,
  showTransparencyGrid,
  onCompositionChange,
  highlighted = false,
  autoSource = null,
  multicamAngle = null,
  onAir = false,
  onAngleTap,
  phoneSkin = false,
}: MultiPreviewSlotProps) {
  const tapStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const isEngineReady = useEngineStore((state) => state.isEngineReady);
  const compositions = useMediaStore((s) => s.compositions);
  const visibleCompositions = useMemo(() => compositions.filter(isUserVisibleComposition), [compositions]);
  const visibleCompositionIds = useMemo(() => new Set(visibleCompositions.map((composition) => composition.id)), [visibleCompositions]);
  const activeCompositionId = useMediaStore((s) => s.activeCompositionId);

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 1920, height: 1080 });
  const [selectorOpen, setSelectorOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Unique target ID for this slot
  const targetId = `mp-${panelId}-slot-${slotIndex}`;

  // Determine which composition to display
  const explicitDisplayedComp = compositionId
    ? visibleCompositions.find((c) => c.id === compositionId)
    : null;
  const displayedCompId = explicitDisplayedComp?.id ?? activeCompositionId;
  const displayedComp = compositions.find((c) => c.id === displayedCompId);
  const autoSourceCompositionId = autoSource?.compositionId;
  const autoSourceLayerIndex = autoSource?.layerIndex;
  const multicamCompositionId = multicamAngle?.compositionId;
  const multicamAngleIndex = multicamAngle?.angleIndex;

  const effectiveResolution = displayedComp
    ? { width: displayedComp.width, height: displayedComp.height }
    : useSettingsStore.getState().outputResolution;
  // Software presentation on Linux reads every frame back: back the canvas at its shown size.
  const canvasBacking = resolvePreviewCanvasBacking(effectiveResolution, canvasSize, currentDevicePixelRatio());

  // Register canvas with engine + render target store + render scheduler
  useEffect(() => {
    if (!isEngineReady || !canvasRef.current) return;

    // Determine source: auto mode (layer-index) vs custom mode (composition/activeComp)
    const autoSourceVisible = autoSourceCompositionId
      ? visibleCompositionIds.has(autoSourceCompositionId)
      : false;
    const customCompositionVisible = compositionId
      ? visibleCompositionIds.has(compositionId)
      : false;
    const source = multicamCompositionId !== undefined && multicamAngleIndex !== undefined
      ? { type: 'multicam-angle' as const, compositionId: multicamCompositionId, angleIndex: multicamAngleIndex }
      : autoSourceVisible && autoSourceCompositionId !== undefined && autoSourceLayerIndex !== undefined
      ? { type: 'layer-index' as const, compositionId: autoSourceCompositionId, layerIndex: autoSourceLayerIndex }
      : compositionId && customCompositionVisible
        ? { type: 'composition' as const, compositionId }
        : { type: 'activeComp' as const };

    const isIndependent = source.type !== 'activeComp';

    const gpuContext = renderHostPort.registerTargetCanvas(targetId, canvasRef.current);
    if (!gpuContext) return;

    useRenderTargetStore.getState().registerTarget({
      id: targetId,
      name: `Multi Preview Slot ${slotIndex + 1}`,
      source,
      destinationType: 'canvas',
      enabled: true,
      showTransparencyGrid,
      canvas: canvasRef.current,
      context: gpuContext,
      window: null,
      isFullscreen: false,
    });

    if (isIndependent) {
      renderScheduler.register(targetId);
    }

    return () => {
      if (isIndependent) {
        renderScheduler.unregister(targetId);
      }
      useRenderTargetStore.getState().unregisterTarget(targetId);
      renderHostPort.unregisterTargetCanvas(targetId);
    };
  }, [isEngineReady, targetId, compositionId, slotIndex, showTransparencyGrid, autoSourceCompositionId, autoSourceLayerIndex, multicamCompositionId, multicamAngleIndex, visibleCompositionIds]);

  // Sync transparency grid flag without full re-registration
  useEffect(() => {
    if (!isEngineReady) return;
    useRenderTargetStore.getState().setTargetTransparencyGrid(targetId, showTransparencyGrid);
    renderHostPort.requestRender();
  }, [isEngineReady, targetId, showTransparencyGrid]);

  // ResizeObserver for aspect-ratio-correct sizing
  useEffect(() => {
    const updateSize = () => {
      if (!containerRef.current) return;
      const containerWidth = containerRef.current.clientWidth;
      const containerHeight = containerRef.current.clientHeight;
      if (containerWidth === 0 || containerHeight === 0) return;

      const videoAspect = effectiveResolution.width / effectiveResolution.height;
      const containerAspect = containerWidth / containerHeight;

      let width: number;
      let height: number;

      if (containerAspect > videoAspect) {
        height = containerHeight;
        width = height * videoAspect;
      } else {
        width = containerWidth;
        height = width / videoAspect;
      }

      setCanvasSize({ width: Math.floor(width), height: Math.floor(height) });
    };

    updateSize();
    const resizeObserver = new ResizeObserver(updateSize);
    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }
    return () => resizeObserver.disconnect();
  }, [effectiveResolution.width, effectiveResolution.height]);

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!selectorOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setSelectorOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [selectorOpen]);

  const handleSelect = useCallback(
    (id: string | null) => {
      onCompositionChange(id);
      setSelectorOpen(false);
    },
    [onCompositionChange]
  );

  return (
    <div
      className={`multi-preview-slot ${highlighted ? 'highlighted' : ''} ${onAir ? 'multicam-on-air' : ''}`}
      ref={containerRef}
      data-testid="multi-preview-slot"
      data-slot-index={slotIndex}
      data-multicam-angle={multicamAngle ? multicamAngle.angleIndex : undefined}
      data-on-air={onAir ? 'true' : undefined}
      onPointerDown={(event) => {
        if (event.pointerType !== 'touch' || !multicamAngle) return;
        tapStartRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
      }}
      onPointerUp={(event) => {
        const start = tapStartRef.current;
        tapStartRef.current = null;
        if (!start || start.pointerId !== event.pointerId || !multicamAngle || !onAngleTap) return;
        if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > TAP_MOVE_TOLERANCE_PX) return;
        onAngleTap(multicamAngle.angleIndex);
      }}
      onPointerCancel={() => { tapStartRef.current = null; }}
    >
      {/* Hover-visible composition dropdown (custom mode only) */}
      {multicamAngle ? (
        <div className="multi-preview-slot-dropdown-wrapper multicam-angle-label">
          <span className="multi-preview-slot-label">{multicamAngle.angleIndex + 1} · {multicamAngle.label}</span>
        </div>
      ) : autoSource ? (
        <div className="multi-preview-slot-dropdown-wrapper">
          <span className="multi-preview-slot-label">{phoneSkin ? `${slotIndex + 1} · ` : ''}{t('Layer {number}', { number: autoSource.layerIndex + 1 })}</span>
        </div>
      ) : (
        <div className="multi-preview-slot-dropdown-wrapper" ref={dropdownRef}>
          <button
            className="multi-preview-slot-dropdown-btn"
            onClick={() => setSelectorOpen(!selectorOpen)}
            title={t('Select composition')}
          >
            <span className="multi-preview-slot-comp-name">
              {phoneSkin
                ? `${slotIndex + 1} · ${displayedComp?.name || (compositionId === null ? t('Active') : t('None'))}`
                : compositionId === null ? t('Active') : displayedComp?.name || t('None')}
            </span>
            <span className="preview-comp-arrow">▼</span>
          </button>
          {selectorOpen && (
            <div className="multi-preview-slot-dropdown">
              <button
                className={`preview-comp-option ${compositionId === null ? 'active' : ''}`}
                onClick={() => handleSelect(null)}
              >
                {t('Active Composition')}
              </button>
              <div className="preview-comp-separator" />
              {visibleCompositions.map((comp) => (
                <button
                  key={comp.id}
                  className={`preview-comp-option ${compositionId === comp.id ? 'active' : ''}`}
                  onClick={() => handleSelect(comp.id)}
                >
                  {comp.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Canvas */}
      <div className={`preview-canvas-wrapper ${showTransparencyGrid ? 'show-transparency-grid' : ''}`}>
        {!isEngineReady ? (
          <div className="multi-preview-slot-placeholder">
            <div className="loading-spinner" />
          </div>
        ) : !displayedComp && compositionId !== null ? (
          <div className="multi-preview-slot-placeholder">
            <span>{t('Select Composition')}</span>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            width={canvasBacking.width}
            height={canvasBacking.height}
            className="preview-canvas"
            style={{
              width: canvasSize.width,
              height: canvasSize.height,
            }}
          />
        )}
      </div>
    </div>
  );
}
