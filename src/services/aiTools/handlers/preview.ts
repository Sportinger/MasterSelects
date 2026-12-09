// Preview & Frame Capture Tool Handlers

import { useTimelineStore } from '../../../stores/timeline';
import type { ToolResult } from '../types';
import { captureFrameGrid } from '../utils';
import { flashPreviewCanvas } from '../aiFeedback';
import { ensureRenderForDiagnostics } from './renderOnce';
import { waitForPreviewFrameReady } from '../../render/frameReadiness';
import {
  captureStableRenderHostFrame,
  captureRenderHostFrame,
  type PreviewCaptureMode,
} from '../previewCapture';

type TimelineStore = ReturnType<typeof useTimelineStore.getState>;

/** How long a frame capture waits for every video layer to show the asked moment. */
const FRAME_READY_TIMEOUT_MS = 3000;

export async function handleCaptureFrame(
  args: Record<string, unknown>,
  timelineStore: TimelineStore
): Promise<ToolResult> {
  const time = args.time as number | undefined;
  const mode = (args.mode as PreviewCaptureMode | undefined) ?? 'auto';
  const settleMs = typeof args.settleMs === 'number' && Number.isFinite(args.settleMs)
    ? Math.max(0, Math.min(1_500, Math.round(args.settleMs)))
    : 120;

  // A DOM screenshot without a seek is a snapshot of the already presented
  // canvas. Re-rendering and PNG-encoding it repeatedly can stall a heavy
  // nested composition; it also defeats this diagnostic fallback's purpose.
  if (mode === 'dom' && time === undefined) {
    const capture = await captureRenderHostFrame('dom');
    if (!capture.success) return capture;
    return { success: true, data: {
      capturedAt: timelineStore.playheadPosition, width: capture.width, height: capture.height,
      mode: capture.mode, requestedMode: mode, canvasSource: capture.canvasSource,
      renderDiagnostics: { requested: false, waitedMs: 0 },
      stabilization: { attempts: 1, stable: false, waitedMs: 0 }, dataUrl: capture.dataUrl,
    } };
  }

  // If time specified, move playhead there first
  if (time !== undefined) {
    timelineStore.setPlayheadPosition(time);
  }

  const renderDiagnostics = await ensureRenderForDiagnostics();
  // After a jump a video layer can still show nothing or an older frame; wait until it shows this moment.
  const frameReady = await waitForPreviewFrameReady(time ?? useTimelineStore.getState().playheadPosition,
    { timeoutMs: FRAME_READY_TIMEOUT_MS });

  // Visual feedback: shutter flash on preview
  flashPreviewCanvas('shutter');

  const stabilized = await captureStableRenderHostFrame(mode, { settleMs });
  const capture = stabilized.capture;
  if (!capture.success) {
    return {
      success: false,
      error: capture.error,
      data: {
        requestedMode: mode,
        renderDiagnostics,
        frameReady,
        stabilization: {
          attempts: stabilized.attempts,
          stable: stabilized.stable,
          waitedMs: stabilized.waitedMs,
        },
      },
    };
  }

  return {
    success: true,
    data: {
      capturedAt: time ?? timelineStore.playheadPosition,
      width: capture.width,
      height: capture.height,
      mode: capture.mode,
      requestedMode: mode,
      ...(capture.canvasSource ? { canvasSource: capture.canvasSource } : {}),
      renderDiagnostics,
      frameReady,
      stabilization: {
        attempts: stabilized.attempts,
        stable: stabilized.stable,
        waitedMs: stabilized.waitedMs,
      },
      dataUrl: capture.dataUrl,
      ...(frameReady.ready ? {} : {
        warning: `Not every video layer shows this moment yet (${frameReady.reason ?? 'not ready'}): `
          + frameReady.missingLayers.map(layer => `${layer.clipId} ${layer.reason}`).join(', '),
      }),
    },
  };
}

export async function handleGetCutPreviewQuad(
  args: Record<string, unknown>,
  timelineStore: TimelineStore
): Promise<ToolResult> {
  const cutTime = args.cutTime as number;
  const frameSpacing = (args.frameSpacing as number) || 0.1;
  const mode = args.mode === 'dom' || args.mode === 'gpu' || args.mode === 'auto'
    ? args.mode
    : 'auto';

  // Generate 8 timestamps: 4 before cut, 4 after cut
  const times: number[] = [];
  // Before: -4, -3, -2, -1 spacing from cut
  for (let i = 4; i >= 1; i--) {
    times.push(cutTime - (i * frameSpacing));
  }
  // After: +0, +1, +2, +3 spacing from cut (starting right at cut)
  for (let i = 0; i < 4; i++) {
    times.push(cutTime + (i * frameSpacing));
  }

  // Capture frames and create grid
  const gridResult = await captureFrameGrid(times, 4, timelineStore, { mode });
  if (!gridResult.success) {
    return gridResult;
  }

  return {
    success: true,
    data: {
      cutTime,
      frameSpacing,
      frameTimes: times,
      mode,
      description: 'Top row: 4 frames BEFORE cut. Bottom row: 4 frames AFTER cut (starting at cut point).',
      ...(gridResult.data ?? {}),
    },
  };
}

export async function handleGetFramesAtTimes(
  args: Record<string, unknown>,
  timelineStore: TimelineStore
): Promise<ToolResult> {
  const times = Array.isArray(args.times)
    ? args.times.filter((time): time is number => typeof time === 'number' && Number.isFinite(time)).slice(0, 16)
    : [];
  if (times.length === 0) {
    return { success: false, error: 'Provide at least one finite frame time.' };
  }
  const requestedColumns = typeof args.columns === 'number' && Number.isFinite(args.columns)
    ? Math.round(args.columns)
    : 4;
  const columns = Math.max(1, Math.min(times.length, requestedColumns));
  const settleMs = typeof args.settleMs === 'number' ? args.settleMs : undefined;
  const mode = args.mode === 'dom' || args.mode === 'gpu' || args.mode === 'auto'
    ? args.mode
    : 'auto';

  const gridResult = await captureFrameGrid(times, columns, timelineStore, { settleMs, mode,
    waitForFrame: time => waitForPreviewFrameReady(time, { timeoutMs: FRAME_READY_TIMEOUT_MS }) });
  if (!gridResult.success) {
    return gridResult;
  }

  return {
    success: true,
    data: {
      frameTimes: times,
      columns,
      settleMs: settleMs ?? 140,
      mode,
      ...(gridResult.data ?? {}),
    },
  };
}
