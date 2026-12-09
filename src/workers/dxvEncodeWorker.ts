// DXV encode worker: pads BC blocks to 16x16 and packs them into DXV 3 frames
// (BC1 -> DXT1, premultiplied BC3 -> DXT5), or (without WebGPU) compresses
// RGBA first with the CPU encoder HAP uses. Keeps per-frame packing off the
// main thread during export.

import { encodeTextureCpu } from '../services/hap/dxtEncodeCpu';
import { DxvDxt1Encoder, DxvDxt5Encoder } from '../services/dxv/core/encoder';

/** 'dxt1' from BC1 blocks, 'dxt5' from BC3 blocks with premultiplied colour. */
export type DxvEncodeFormat = 'dxt1' | 'dxt5';

export interface DxvEncodePackRequest {
  id: number;
  kind: 'pack';
  format: DxvEncodeFormat;
  /** BC1 / premultiplied BC3 blocks of the unpadded picture (transferred). */
  blocks: ArrayBuffer;
  width: number;
  height: number;
}

export interface DxvEncodeCpuRequest {
  id: number;
  kind: 'encode-pack';
  format: DxvEncodeFormat;
  /** RGBA8 pixels (transferred). */
  pixels: ArrayBuffer;
  width: number;
  height: number;
}

export type DxvEncodeWorkerRequest = DxvEncodePackRequest | DxvEncodeCpuRequest;

export type DxvEncodeWorkerResponse =
  | { id: number; ok: true; frame: ArrayBuffer }
  | { id: number; ok: false; error: string };

let encoder: DxvDxt1Encoder | DxvDxt5Encoder | null = null;
let encoderFormat: DxvEncodeFormat | null = null;

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<DxvEncodeWorkerRequest>) => void) | null;
  postMessage(message: DxvEncodeWorkerResponse, transfer?: Transferable[]): void;
};

scope.onmessage = (event: MessageEvent<DxvEncodeWorkerRequest>) => {
  const request = event.data;
  try {
    if (!encoder || encoderFormat !== request.format || encoder.width !== request.width || encoder.height !== request.height) {
      encoder = request.format === 'dxt5'
        ? new DxvDxt5Encoder(request.width, request.height)
        : new DxvDxt1Encoder(request.width, request.height);
      encoderFormat = request.format;
    }
    const blocks = request.kind === 'pack'
      ? new Uint8Array(request.blocks)
      : encodeTextureCpu(request.format === 'dxt5' ? 'bc3-premultiplied' : 'bc1', new Uint8Array(request.pixels), request.width, request.height);
    const frame = encoder.encode(blocks);
    const buffer = frame.buffer as ArrayBuffer;
    scope.postMessage({ id: request.id, ok: true, frame: buffer }, [buffer]);
  } catch (error) {
    scope.postMessage({
      id: request.id,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
