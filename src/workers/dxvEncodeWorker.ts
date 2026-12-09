// DXV encode worker: pads BC1 blocks to 16x16 and packs them into DXV 3 DXT1
// frames, or (without WebGPU) BC1-compresses RGBA first with the CPU encoder
// HAP uses. Keeps per-frame packing off the main thread during export.

import { encodeTextureCpu } from '../services/hap/dxtEncodeCpu';
import { DxvDxt1Encoder } from '../services/dxv/core/encoder';

export interface DxvEncodePackRequest {
  id: number;
  kind: 'pack';
  /** BC1 blocks of the unpadded picture (transferred). */
  blocks: ArrayBuffer;
  width: number;
  height: number;
}

export interface DxvEncodeCpuRequest {
  id: number;
  kind: 'encode-pack';
  /** RGBA8 pixels (transferred). */
  pixels: ArrayBuffer;
  width: number;
  height: number;
}

export type DxvEncodeWorkerRequest = DxvEncodePackRequest | DxvEncodeCpuRequest;

export type DxvEncodeWorkerResponse =
  | { id: number; ok: true; frame: ArrayBuffer }
  | { id: number; ok: false; error: string };

let encoder: DxvDxt1Encoder | null = null;

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<DxvEncodeWorkerRequest>) => void) | null;
  postMessage(message: DxvEncodeWorkerResponse, transfer?: Transferable[]): void;
};

scope.onmessage = (event: MessageEvent<DxvEncodeWorkerRequest>) => {
  const request = event.data;
  try {
    if (!encoder || encoder.width !== request.width || encoder.height !== request.height) {
      encoder = new DxvDxt1Encoder(request.width, request.height);
    }
    const blocks = request.kind === 'pack'
      ? new Uint8Array(request.blocks)
      : encodeTextureCpu('bc1', new Uint8Array(request.pixels), request.width, request.height);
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
