// TargetPreview - live preview canvas for the selected output target
// Sliced output rendering is handled by the main render loop via previewingTargetId

import { useEffect, useRef } from 'react';
import { useRenderTargetStore } from '../../stores/renderTargetStore';
import { useSliceStore } from '../../stores/sliceStore';
import { renderScheduler } from '../../services/renderScheduler';
import { renderHostPort } from '../../services/render/renderHostPort';
import { t } from '../../i18n';

interface TargetPreviewProps {
  targetId: string | null;
}

const PREVIEW_ID = '__om_preview__';

export function TargetPreview({ targetId }: TargetPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const registeredRef = useRef(false);

  // Get the source from the selected target
  const selectedTarget = useRenderTargetStore((s) => targetId ? s.targets.get(targetId) ?? null : null);
  const source = selectedTarget?.source ?? null;

  // Tell the slice store which target we're previewing (so the engine can look up its slices)
  useEffect(() => {
    useSliceStore.getState().setPreviewingTargetId(targetId);
    return () => {
      useSliceStore.getState().setPreviewingTargetId(null);
    };
  }, [targetId]);

  // Request a render frame whenever slice config or active tab changes (engine idle when paused)
  const sliceConfig = useSliceStore((s) => targetId ? s.configs.get(targetId) : undefined);
  const activeTab = useSliceStore((s) => s.activeTab);
  useEffect(() => {
    renderHostPort.requestRender();
  }, [sliceConfig, activeTab]);

  useEffect(() => {
    if (!canvasRef.current || !source) {
      // Cleanup if no source
      if (registeredRef.current) {
        renderScheduler.unregister(PREVIEW_ID);
        useRenderTargetStore.getState().unregisterTarget(PREVIEW_ID);
        renderHostPort.unregisterTargetCanvas(PREVIEW_ID);
        registeredRef.current = false;
      }
      return;
    }

    // Register canvas with engine
    const gpuContext = renderHostPort.registerTargetCanvas(PREVIEW_ID, canvasRef.current);
    if (!gpuContext) return;

    // Register as render target
    useRenderTargetStore.getState().registerTarget({
      id: PREVIEW_ID,
      name: 'Output Manager Preview',
      source,
      destinationType: 'canvas',
      enabled: true,
      showTransparencyGrid: false,
      canvas: canvasRef.current,
      context: gpuContext,
      window: null,
      isFullscreen: false,
    });

    // Register with scheduler for independent sources
    if (source.type !== 'activeComp') {
      renderScheduler.register(PREVIEW_ID);
    }

    registeredRef.current = true;
    // A re-registered canvas starts empty; the engine idles while paused, so ask for a frame now
    // (otherwise switching targets or sources while paused leaves the preview black).
    renderHostPort.requestRender();

    return () => {
      if (source.type !== 'activeComp') {
        renderScheduler.unregister(PREVIEW_ID);
      }
      useRenderTargetStore.getState().unregisterTarget(PREVIEW_ID);
      renderHostPort.unregisterTargetCanvas(PREVIEW_ID);
      registeredRef.current = false;
    };
  }, [source]);

  if (!targetId || !source) {
    return (
      <div className="om-preview-empty">
        <span>{t('Select a target to preview')}</span>
      </div>
    );
  }

  return (
    <div className="om-preview">
      <canvas
        ref={canvasRef}
        width={1920}
        height={1080}
        className="om-preview-canvas"
      />
    </div>
  );
}
