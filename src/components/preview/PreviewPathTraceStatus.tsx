// Preview toolbar, path traced compositions: quality preset and the path tracer's live status.

import { useEffect, useState } from 'react';
import { getPtStatus, subscribePtStatus } from '../../engine/native3d/pathtrace/runtime/ptStatus';
import type { CompositionRenderSettings, PtStatus } from '../../engine/native3d/pathtrace/contracts/ptTypes';
import { updateCompositionRenderSettings } from './compositionRenderSettings';
import { setPtRegionDrawing, usePtRegionDrawing } from './PathTraceRegionOverlay';
import { NativePathTraceBenchmark } from './NativePathTraceBenchmark';
import { msg, t } from '../../i18n';

/** Still image quality of the path tracer: samples until the image is done, and path length. */
export const PT_QUALITY_PRESETS = [
  { id: 'draft', label: msg('Draft'), stillSamples: 64, maxBounces: 4 },
  { id: 'standard', label: msg('Standard'), stillSamples: 256, maxBounces: 8 },
  { id: 'high', label: msg('High'), stillSamples: 1024, maxBounces: 12 },
] as const;

/** Status updates arrive every frame; the chip refreshes a few times per second. */
const REFRESH_MS = 250;

function usePtStatus(): PtStatus | null {
  const [status, setStatus] = useState<PtStatus | null>(() => getPtStatus('main'));
  useEffect(() => {
    let pending: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribePtStatus(() => {
      pending ??= setTimeout(() => { pending = null; setStatus(getPtStatus('main')); }, REFRESH_MS);
    });
    return () => { unsubscribe(); if (pending) clearTimeout(pending); };
  }, []);
  return status;
}

function statusText(status: PtStatus): string {
  switch (status.state) {
    case 'fallback': return t('Raster fallback');
    case 'realtime': return t('Realtime');
    case 'denoising': return t('{samples} spp · Denoising', { samples: status.samples });
    case 'converged': return t('{samples} spp · Done', { samples: status.samples });
    case 'converging': {
      const samples = status.partialSample
        ? (Math.floor((status.samples + status.partialSample) * 100) / 100).toFixed(2) : status.samples;
      return t('{samples} / {target} spp', { samples, target: status.targetSamples });
    }
    default: return '';
  }
}

export function PreviewPathTraceStatus({ compositionId, settings }: { compositionId: string; settings: CompositionRenderSettings }) {
  const status = usePtStatus();
  const presetIndex = PT_QUALITY_PRESETS.findIndex(preset => preset.stillSamples === settings.stillSamples && preset.maxBounces === settings.maxBounces);
  const preset = presetIndex >= 0 ? PT_QUALITY_PRESETS[presetIndex] : null;
  const next = PT_QUALITY_PRESETS[(presetIndex + 1) % PT_QUALITY_PRESETS.length];
  const fallback = status?.state === 'fallback';
  const drawing = usePtRegionDrawing();
  const hasRegion = !!settings.region;
  return (
    <>
      {import.meta.env.DEV && <>
        <button type="button" className="preview-edit-btn"
          onPointerUp={event => event.currentTarget.blur()}
          aria-label={t('Preview backend {backend}', { backend: settings.previewBackend === 'optix' ? 'OptiX' : 'WebGPU' })}
          title={t('Experimental native OptiX preview for fiber scenes. Requires the matching native helper. Export uses WebGPU.')}
          onClick={() => updateCompositionRenderSettings(compositionId, { previewBackend: settings.previewBackend === 'optix' ? 'webgpu' : 'optix' })}>
          {settings.previewBackend === 'optix' ? t('OptiX') : t('WebGPU')}
        </button>
        {settings.previewBackend !== 'optix' && <NativePathTraceBenchmark />}
      </>}
      <button
        type="button"
        className="preview-edit-btn preview-render-quality-btn"
        title={t('Path tracing quality {quality} ({samples} samples, {bounces} bounces). Click: {next}', {
          quality: preset ? t(preset.label) : t('Custom'),
          samples: settings.stillSamples,
          bounces: settings.maxBounces,
          next: t(next.label),
        })}
        aria-label={t('Path tracing quality {quality}', { quality: preset ? t(preset.label) : t('Custom') })}
        onPointerUp={event => event.currentTarget.blur()}
        onClick={() => updateCompositionRenderSettings(compositionId, { stillSamples: next.stillSamples, maxBounces: next.maxBounces })}
      >
        {preset ? t(preset.label) : t('Custom')}
      </button>
      <button
        type="button"
        className={`preview-edit-btn preview-render-region-btn ${drawing || hasRegion ? 'active' : ''}`}
        aria-pressed={drawing || hasRegion}
        onPointerUp={event => event.currentTarget.blur()}
        title={drawing ? t('Drag over the preview to set the render region (Esc cancels)')
          : hasRegion ? t('Render region active: click to render the whole image again') : t('Render region: refine only part of the still image')}
        onClick={() => {
          if (drawing) setPtRegionDrawing(false);
          else if (hasRegion) updateCompositionRenderSettings(compositionId, { region: undefined });
          else setPtRegionDrawing(true);
        }}
      >
        {t('Region')}
      </button>
      {status && status.engine === 'path-traced' && (
        <span
          className={`preview-render-status ${fallback ? 'fallback' : ''}`}
          role="status"
          title={status.nativeMessage || (fallback
            ? t('Path tracing fell back to raster: {reason}', { reason: status.fallbackReason ?? t('unknown reason') })
            : status.nsPerSample
              ? t('{width} × {height} render size, {megabytes} MB GPU, {nanoseconds} ns per pixel sample', {
                width: status.renderSize.width,
                height: status.renderSize.height,
                megabytes: (status.gpuBytes / 1048576).toFixed(0),
                nanoseconds: status.nsPerSample.toFixed(0),
              })
              : t('{width} × {height} render size, {megabytes} MB GPU', {
                width: status.renderSize.width,
                height: status.renderSize.height,
                megabytes: (status.gpuBytes / 1048576).toFixed(0),
              }))}
        >
          {status.previewBackend === 'optix' ? 'OptiX · ' : status.nativeMessage ? `${t('WebGPU fallback')} · ` : ''}
          {status.previewBackend === 'optix' && status.nativeMessage ? status.nativeMessage : statusText(status)}
        </span>
      )}
    </>
  );
}
