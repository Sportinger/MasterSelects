// DXV decode worker. GPU path: the frame's BC blocks are unpacked here and
// uploaded as compressed WebGPU textures, rendered into an OffscreenCanvas and
// returned as a GPU-backed VideoFrame. CPU path (no WebGPU, no BC textures, or
// a GPU result that fails the first-frame check): full decode to RGBA here.
// The first GPU frame is read back and compared with the CPU decode, because
// some Linux drivers report success and composite nothing.

import { DxvGpuDecoder } from '../services/dxv/core/gpuDecoder';
import { decodeDxvFrame } from '../services/dxv/core/codec';
import type { DxvTextureFormat } from '../services/dxv/core/formats';
import { dxvTextureHasAlpha } from '../services/dxv/core/formats';
import { peekDxvTextureFormat } from '../services/dxv/core/frame';

export interface DxvDecodeWorkerRequest {
  id: number;
  /** Encoded DXV sample (transferred). */
  packet: ArrayBuffer;
  width: number;
  height: number;
  /** Microseconds, for the VideoFrame of the GPU path. */
  timestamp: number;
  duration: number;
  /** Try the WebGPU path. */
  gpu: boolean;
}

export type DxvDecodeWorkerResponse =
  | { id: number; ok: true; kind: 'frame'; frame: VideoFrame; format: DxvTextureFormat; hasAlpha: boolean }
  | {
    id: number;
    ok: true;
    kind: 'rgba';
    rgba: ArrayBuffer;
    format: DxvTextureFormat;
    hasAlpha: boolean;
    /** Set once when the GPU path was given up, with the reason. */
    gpuFallbackReason?: string;
  }
  | { id: number; ok: false; error: string };

interface GpuState {
  decoder: DxvGpuDecoder;
  canvas: OffscreenCanvas;
  context: GPUCanvasContext;
  verified: boolean;
}

let gpuState: GpuState | null = null;
let gpuPending: Promise<GpuState> | null = null;
let gpuDisabledReason: string | null = null;
let gpuReasonReported = false;

async function openGpu(width: number, height: number): Promise<GpuState> {
  const decoder = await DxvGpuDecoder.create({ width, height });
  try {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('webgpu') as GPUCanvasContext | null;
    if (!context) throw new Error('OffscreenCanvas has no WebGPU context');
    context.configure({ device: decoder.device, format: 'rgba8unorm', alphaMode: 'premultiplied' });
    return { decoder, canvas, context, verified: false };
  } catch (error) {
    decoder.destroy();
    throw error;
  }
}

function disableGpu(reason: string): void {
  gpuDisabledReason = reason;
  gpuState?.decoder.destroy();
  gpuState = null;
  gpuPending = null;
}

/** Compare the GPU frame with the CPU decode; returns why they differ, or null. */
async function verifyGpuFrame(frame: VideoFrame, cpu: Uint8Array, width: number, height: number): Promise<string | null> {
  const size = frame.allocationSize();
  const pixels = new Uint8Array(size);
  await frame.copyTo(pixels);
  const format = frame.format ?? '';
  if (!/^(RGBA|RGBX|BGRA|BGRX)$/.test(format) || size < width * height * 4) {
    return `unexpected GPU frame layout ${format} (${size} bytes)`;
  }
  const bgr = format.startsWith('BGR');
  const hasAlpha = !format.endsWith('X');
  let worst = 0;
  let total = 0;
  let lit = 0;
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    const alpha = cpu[o + 3];
    for (let c = 0; c < 3; c++) {
      const g = pixels[o + (bgr ? 2 - c : c)];
      if (g) lit++;
      if (alpha < 64) continue;
      const diff = Math.abs(g - cpu[o + c]);
      worst = Math.max(worst, diff);
      total += diff;
    }
    if (hasAlpha) worst = Math.max(worst, Math.abs(pixels[o + 3] - alpha));
  }
  const mean = total / (width * height * 3);
  const cpuLit = cpu.some((value, index) => index % 4 !== 3 && value > 0);
  if (cpuLit && lit === 0) return 'GPU frame is empty (driver composited nothing)';
  if (worst > 16 || mean > 2) return `GPU frame differs from the CPU decode (max ${worst}, mean ${mean.toFixed(2)})`;
  return null;
}

async function decodeOnGpu(request: DxvDecodeWorkerRequest, packet: Uint8Array): Promise<VideoFrame | null> {
  if (!request.gpu || gpuDisabledReason) return null;
  if (!gpuState) {
    gpuPending ??= openGpu(request.width, request.height);
    try {
      gpuState = await gpuPending;
    } catch (error) {
      disableGpu(error instanceof Error ? error.message : String(error));
      return null;
    }
  }
  const state = gpuState;
  if (state.decoder.width !== request.width || state.decoder.height !== request.height) {
    disableGpu(`frame size changed to ${request.width}x${request.height}`);
    return null;
  }
  state.decoder.decode(packet, state.context.getCurrentTexture());
  const frame = new VideoFrame(state.canvas, {
    timestamp: request.timestamp,
    ...(request.duration > 0 ? { duration: request.duration } : {}),
    alpha: 'keep',
  });
  if (!state.verified) {
    const cpu = decodeDxvFrame(packet, request.width, request.height).rgba;
    const problem = await verifyGpuFrame(frame, cpu, request.width, request.height);
    if (problem) {
      frame.close();
      disableGpu(problem);
      return null;
    }
    state.verified = true;
  }
  return frame;
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<DxvDecodeWorkerRequest>) => void) | null;
  postMessage(message: DxvDecodeWorkerResponse, transfer?: Transferable[]): void;
};

scope.onmessage = (event: MessageEvent<DxvDecodeWorkerRequest>) => {
  const request = event.data;
  void (async () => {
    try {
      const packet = new Uint8Array(request.packet);
      const format = peekDxvTextureFormat(packet);
      if (!format) throw new Error('DXV: unknown frame header');
      const hasAlpha = dxvTextureHasAlpha(format);
      let frame: VideoFrame | null = null;
      try {
        frame = await decodeOnGpu(request, packet);
      } catch (error) {
        disableGpu(error instanceof Error ? error.message : String(error));
      }
      if (frame) {
        scope.postMessage({ id: request.id, ok: true, kind: 'frame', frame, format, hasAlpha }, [frame]);
        return;
      }
      const decoded = decodeDxvFrame(packet, request.width, request.height);
      const buffer = decoded.rgba.buffer as ArrayBuffer;
      const reportReason = request.gpu && gpuDisabledReason && !gpuReasonReported;
      if (reportReason) gpuReasonReported = true;
      scope.postMessage({
        id: request.id,
        ok: true,
        kind: 'rgba',
        rgba: buffer,
        format: decoded.format,
        hasAlpha: decoded.hasAlpha,
        ...(reportReason ? { gpuFallbackReason: gpuDisabledReason! } : {}),
      }, [buffer]);
    } catch (error) {
      scope.postMessage({
        id: request.id,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  })();
};
