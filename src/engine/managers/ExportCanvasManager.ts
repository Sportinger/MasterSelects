// ExportCanvasManager - Extracted from WebGPUEngine
// Owns export canvas lifecycle, export/RAM-preview state flags

import { prefersSoftwareTimelineCanvas } from '../../utils/canvasPlatform';
import { Logger } from '../../services/logger';

const log = Logger.create('ExportCanvasManager');

export class ExportCanvasManager {
  private exportCanvas: OffscreenCanvas | null = null;
  private exportCanvasContext: GPUCanvasContext | null = null;
  private isExporting = false;
  private isGeneratingRamPreview = false;
  private stackedAlpha = false;
  private exportCanvasCaptureFailed = false;
  /**
   * Who last removed the canvas. An export session only captures from a canvas it initialized, so a
   * missing one means another session or teardown removed it meanwhile (3.1.6, 3.4.3: "Export canvas not
   * initialized" after failed or repeated exports, cause unknown); the next report names the remover.
   */
  private lastRemoval: { by: 'cleanup' | 'reinit' | 'destroy'; at: number; caller: string | undefined } | null = null;

  // --- State Flags ---

  setExporting(exporting: boolean): void {
    this.isExporting = exporting;
    log.info('Export mode', { enabled: exporting });
  }

  getIsExporting(): boolean {
    return this.isExporting;
  }

  setGeneratingRamPreview(generating: boolean): void {
    this.isGeneratingRamPreview = generating;
  }

  getIsGeneratingRamPreview(): boolean {
    return this.isGeneratingRamPreview;
  }

  /** True when preview canvases should be skipped (exporting or RAM preview) */
  shouldSkipPreviewOutput(): boolean {
    return this.isGeneratingRamPreview || this.isExporting;
  }

  // --- Export Canvas Lifecycle ---

  getExportCanvasContext(): GPUCanvasContext | null {
    return this.exportCanvasContext;
  }

  getExportCanvas(): OffscreenCanvas | null {
    return this.exportCanvas;
  }

  isStackedAlpha(): boolean {
    return this.stackedAlpha;
  }

  /**
   * Initialize export canvas for zero-copy VideoFrame creation.
   * Call this before starting export with the target resolution.
   * When stackedAlpha is true, canvas height is doubled (RGB top + alpha-as-luma bottom).
   */
  initExportCanvas(device: GPUDevice, width: number, height: number, stackedAlpha = false): boolean {
    this.removeExportCanvas('reinit');
    this.exportCanvasCaptureFailed = false;
    this.stackedAlpha = stackedAlpha;
    // Mesa can return a valid but black VideoFrame from a GPU canvas. Use the
    // compositor texture readback path, also used by software preview output.
    if (prefersSoftwareTimelineCanvas()) return false;
    const canvasHeight = stackedAlpha ? height * 2 : height;
    this.exportCanvas = new OffscreenCanvas(width, canvasHeight);
    const ctx = this.exportCanvas.getContext('webgpu');
    if (!ctx) {
      log.error('Failed to get WebGPU context from OffscreenCanvas');
      this.exportCanvas = null;
      return false;
    }

    const preferredFormat = navigator.gpu.getPreferredCanvasFormat();
    ctx.configure({
      device,
      format: preferredFormat,
      alphaMode: 'premultiplied',
    });

    this.exportCanvasContext = ctx;
    log.info('Export canvas initialized', { width, height: canvasHeight, stackedAlpha, format: preferredFormat });
    return true;
  }

  /**
   * Create VideoFrame directly from the export canvas (zero-copy path).
   * Must call render() first to populate the canvas.
   * Snapshot immediately after queue.submit(), before yielding to another task.
   * VideoFrame retains the submitted canvas image; the browser synchronizes GPU
   * access internally. A queue-wide JS wait serializes render and encode, and
   * lets cleanup/reinitialization replace the source before it is captured.
   */
  async createVideoFrameFromExport(_device: GPUDevice, timestamp: number, duration: number): Promise<VideoFrame | null> {
    const canvas = this.exportCanvas;
    if (!canvas) {
      const removal = this.lastRemoval;
      log.error('Export canvas not initialized', removal
        ? { removedBy: removal.by, removedMsAgo: Date.now() - removal.at, caller: removal.caller, exporting: this.isExporting }
        : { removedBy: null, exporting: this.isExporting });
      return null;
    }
    // The caller uses pixel readback after a capture failure. Do not retry an
    // unsupported canvas-to-VideoFrame path on every remaining export frame.
    if (this.exportCanvasCaptureFailed) return null;

    try {
      const frame = new VideoFrame(canvas, {
        timestamp,
        duration,
        alpha: 'discard',
      });
      return frame;
    } catch (e) {
      if (this.exportCanvas === canvas) this.exportCanvasCaptureFailed = true;
      log.error('Failed to create VideoFrame from export canvas', e);
      return null;
    }
  }

  /**
   * Cleanup export canvas after export completes.
   */
  cleanupExportCanvas(): void {
    this.removeExportCanvas('cleanup');
  }

  private removeExportCanvas(by: 'cleanup' | 'reinit' | 'destroy'): void {
    if (this.exportCanvas) {
      // Stack frames below this manager: in production the chunk positions of the caller.
      const caller = new Error().stack?.split('\n').slice(3, 7).map(line => line.trim()).join(' | ');
      this.lastRemoval = { by, at: Date.now(), caller };
    }
    this.exportCanvasContext = null;
    this.exportCanvas = null;
    this.stackedAlpha = false;
    log.debug('Export canvas cleaned up', { by });
  }

  destroy(): void {
    this.removeExportCanvas('destroy');
    this.isExporting = false;
    this.isGeneratingRamPreview = false;
  }
}
