// libavcodec (LGPL WASM) decode worker for MXF essence. One decoder per worker;
// the frame provider owns ordering and cancellation. Frames are built here and
// transferred as VideoFrames.
//  - `decode`: one independent (intra) packet -> exactly one frame (DNxHD, IMX).
//  - `feed`/`drain`/`reset`: stateful long-GOP stream; frames come out in display
//    order stamped with the packet timestamps (MPEG-2 Long GOP).
// With `threads` above 1 the pthread build decodes with frame threads; it needs a
// cross-origin isolated page and falls back to the single-thread build otherwise.

import { libavThreadsUnavailableReason } from '../services/mediaRuntime/codec/libavThreads';

export type LibavWorkerCodec = 'dnxhd' | 'mpeg2video' | 'hevc';

export type LibavDecodeWorkerRequest =
  | {
      type: 'open';
      codec: LibavWorkerCodec;
      description?: Uint8Array;
      colorSpace?: VideoColorSpaceInit;
      /** Emit 8-bit I420/I422 even for 10-bit essence (Canvas2D consumers). */
      eightBit: boolean;
      visibleRect: { x: number; y: number; width: number; height: number } | null;
      colorMatrix: 'bt709' | 'smpte170m';
      /** Data levels override: label frames full range so superwhites survive conversion. */
      fullRange?: boolean;
      frameDurationUs: number;
      /** Blend-deinterlace frames the decoder flags as interlaced (plan D3: on by default). */
      deinterlace: boolean;
      /**
       * Frame threads for the long-GOP stream (`feed`/`drain`). The decoder then releases
       * a picture only after `threads - 1` further packets; `decode` needs 1.
       */
      threads?: number;
    }
  | { type: 'decode'; id: number; packet: ArrayBuffer; timestampUs: number; durationUs: number }
  | { type: 'feed'; packet: ArrayBuffer; timestampUs: number }
  | { type: 'drain'; id: number }
  | { type: 'reset' }
  | { type: 'close' };

export type LibavDecodeWorkerResponse =
  /** `threads` is what the decoder really runs; `threadNote` says why it is fewer than asked. */
  | { type: 'opened'; threads: number; threadNote: string | null }
  | { type: 'frame'; id: number; frame: VideoFrame; interlaced: boolean; topFieldFirst: boolean }
  /** Frame produced by the long-GOP stream (`feed`/`drain`). */
  | { type: 'stream-frame'; frame: VideoFrame; interlaced: boolean; topFieldFirst: boolean }
  | { type: 'fed' }
  | { type: 'drained'; id: number }
  | { type: 'error'; id: number | null; error: string };

interface LibavModule {
  HEAPU8: Uint8Array;
  /** Pthread build only: its shared memory grows on any thread, which leaves HEAPU8 stale. */
  wasmMemory?: WebAssembly.Memory;
  /** Builds since the pthread variant: frame threads the open decoder runs. */
  _dec_threads?(dec: number): number;
  _dec_open(name: number, extra: number, extraSize: number, threads: number): number;
  _dec_send(dec: number, data: number, size: number, pts: number): number;
  _dec_receive(dec: number): number;
  _dec_flush(dec: number): void;
  _dec_close(dec: number): void;
  _dec_width(dec: number): number;
  _dec_height(dec: number): number;
  _dec_pix_fmt(dec: number): number;
  _dec_interlaced(dec: number): number;
  _dec_pts(dec: number): number;
  _dec_tff(dec: number): number;
  _dec_plane(dec: number, index: number): number;
  _dec_stride(dec: number, index: number): number;
  _dec_pix_fmt_yuv422p10(): number;
  _dec_pix_fmt_yuv422p(): number;
  _dec_pix_fmt_yuv420p10(): number;
  _dec_pix_fmt_yuv420p(): number;
  _dec_malloc(size: number): number;
  _dec_free(ptr: number): void;
}

/** DOM typings lag behind Chromium's high-bit-depth formats (I422P10 etc.). */
type PixelFormatName = 'I420' | 'I422' | 'I420P10' | 'I422P10';

interface PixelLayout {
  format: PixelFormatName;
  bytesPerSample: 1 | 2;
  chromaHeightDivisor: 1 | 2;
  sourceBytesPerSample: 1 | 2;
}

let module: LibavModule | null = null;
/** Threads the loaded build can run: 1 for the single-thread build. */
let moduleThreads = 1;
let threadNote: string | null = null;
let decoder = 0;
let options: Extract<LibavDecodeWorkerRequest, { type: 'open' }> | null = null;
let layouts = new Map<number, PixelLayout>();

type LibavFactory = (moduleArg?: { pthreadPoolSize?: number }) => Promise<LibavModule>;

async function instantiate(name: string, moduleArg?: { pthreadPoolSize?: number }): Promise<LibavModule> {
  // Served from /public so the LGPL binary stays a separate, replaceable file.
  const url = new URL(`/wasm/libavcodec/${name}.js`, self.location.origin).href;
  const factory = (await import(/* @vite-ignore */ url)).default as LibavFactory;
  return factory(moduleArg);
}

/** Current view of the WASM memory; the pthread build's HEAPU8 is stale after growth elsewhere. */
function heapOf(m: LibavModule): Uint8Array {
  const memory = m.wasmMemory;
  if (memory && m.HEAPU8.buffer !== memory.buffer) m.HEAPU8 = new Uint8Array(memory.buffer);
  return m.HEAPU8;
}

async function loadModule(threads: number): Promise<LibavModule> {
  if (module) return module;
  if (threads > 1) {
    threadNote = libavThreadsUnavailableReason({
      crossOriginIsolated: self.crossOriginIsolated === true,
      hasSharedArrayBuffer: typeof SharedArrayBuffer !== 'undefined',
    });
    if (!threadNote) {
      // Every frame thread is preloaded: one started later would need this worker's
      // event loop, which is blocked inside the decoder by then.
      try {
        module = await instantiate('libavcodec-mt', { pthreadPoolSize: threads });
        moduleThreads = threads;
      } catch (error) {
        threadNote = `the threaded decoder did not start (${error instanceof Error ? error.message : String(error)})`;
      }
    }
  }
  module ??= await instantiate('libavcodec');
  layouts = new Map<number, PixelLayout>([
    [module._dec_pix_fmt_yuv422p(), { format: 'I422', bytesPerSample: 1, chromaHeightDivisor: 1, sourceBytesPerSample: 1 }],
    [module._dec_pix_fmt_yuv420p(), { format: 'I420', bytesPerSample: 1, chromaHeightDivisor: 2, sourceBytesPerSample: 1 }],
    [module._dec_pix_fmt_yuv422p10(), { format: 'I422P10', bytesPerSample: 2, chromaHeightDivisor: 1, sourceBytesPerSample: 2 }],
    [module._dec_pix_fmt_yuv420p10(), { format: 'I420P10', bytesPerSample: 2, chromaHeightDivisor: 2, sourceBytesPerSample: 2 }],
  ]);
  return module;
}

function openDecoder(m: LibavModule, codec: LibavWorkerCodec, description: Uint8Array | undefined, threads: number): number {
  const name = new TextEncoder().encode(`${codec}\0`);
  const namePtr = m._dec_malloc(name.length);
  heapOf(m).set(name, namePtr);
  const extraPtr = description?.length ? m._dec_malloc(description.length) : 0;
  if (extraPtr && description) heapOf(m).set(description, extraPtr);
  const handle = m._dec_open(namePtr, extraPtr, description?.length ?? 0, threads);
  if (extraPtr) m._dec_free(extraPtr);
  m._dec_free(namePtr);
  if (!handle) throw new Error(`libavcodec could not open ${codec}`);
  return handle;
}

/**
 * Linear-blend deinterlace of one plane in place: each line becomes
 * (above + 2 * line + below) / 4, which removes field combing on motion.
 */
function blendDeinterlacePlane(data: Uint8Array, offset: number, stride: number, rows: number, sixteenBit: boolean): void {
  if (rows < 3) return;
  const samples = sixteenBit ? stride / 2 : stride;
  const view = sixteenBit
    ? new Uint16Array(data.buffer, data.byteOffset + offset, samples * rows)
    : data.subarray(offset, offset + stride * rows);
  const previous = view.slice(0, samples);
  const current = new (sixteenBit ? Uint16Array : Uint8Array)(samples);
  for (let y = 1; y < rows - 1; y += 1) {
    const row = y * samples;
    current.set(view.subarray(row, row + samples));
    for (let x = 0; x < samples; x += 1) {
      view[row + x] = (previous[x]! + 2 * current[x]! + view[row + samples + x]! + 2) >> 2;
    }
    previous.set(current);
  }
}

function buildFrame(m: LibavModule, timestampUs: number, durationUs: number): VideoFrame {
  const width = m._dec_width(decoder);
  const height = m._dec_height(decoder);
  const source = layouts.get(m._dec_pix_fmt(decoder));
  if (!source) throw new Error(`Unsupported libavcodec pixel format ${m._dec_pix_fmt(decoder)}`);
  const toEightBit = options!.eightBit && source.sourceBytesPerSample === 2;
  const bytesPerSample = toEightBit ? 1 : source.bytesPerSample;
  const format: PixelFormatName = toEightBit
    ? (source.chromaHeightDivisor === 2 ? 'I420' : 'I422')
    : source.format;
  const chromaWidth = Math.ceil(width / 2);
  const chromaHeight = Math.ceil(height / source.chromaHeightDivisor);
  const planeSizes = [
    { w: width, h: height },
    { w: chromaWidth, h: chromaHeight },
    { w: chromaWidth, h: chromaHeight },
  ];
  const total = planeSizes.reduce((sum, p) => sum + p.w * p.h * bytesPerSample, 0);
  const out = new Uint8Array(total);
  const layout: PlaneLayout[] = [];
  let offset = 0;
  const heap = heapOf(m);
  for (let plane = 0; plane < 3; plane += 1) {
    const { w, h } = planeSizes[plane]!;
    const srcPtr = m._dec_plane(decoder, plane);
    const srcStride = m._dec_stride(decoder, plane);
    const rowBytes = w * bytesPerSample;
    layout.push({ offset, stride: rowBytes });
    if (!toEightBit && srcStride === rowBytes) {
      // Tightly packed plane: one copy instead of one per row.
      out.set(heap.subarray(srcPtr, srcPtr + rowBytes * h), offset);
      offset += rowBytes * h;
      continue;
    }
    for (let y = 0; y < h; y += 1) {
      const row = srcPtr + y * srcStride;
      if (toEightBit) {
        for (let x = 0; x < w; x += 1) {
          const v = heap[row + x * 2]! | (heap[row + x * 2 + 1]! << 8);
          out[offset + x] = v >> 2;
        }
      } else {
        out.set(heap.subarray(row, row + rowBytes), offset);
      }
      offset += rowBytes;
    }
  }
  if (options!.deinterlace && m._dec_interlaced(decoder) === 1) {
    for (const [plane, { h }] of planeSizes.entries()) {
      blendDeinterlacePlane(out, layout[plane]!.offset, layout[plane]!.stride, h, bytesPerSample === 2);
    }
  }
  const visible = options!.visibleRect;
  return new VideoFrame(out, {
    format: format as VideoPixelFormat,
    codedWidth: width,
    codedHeight: height,
    ...(visible && visible.y + visible.height <= height && visible.x + visible.width <= width
      ? { visibleRect: visible }
      : {}),
    layout,
    timestamp: timestampUs,
    ...(durationUs > 0 ? { duration: durationUs } : {}),
    colorSpace: options!.colorSpace ?? {
      primaries: options!.colorMatrix === 'bt709' ? 'bt709' : 'smpte170m',
      transfer: options!.colorMatrix === 'bt709' ? 'bt709' : 'smpte170m',
      matrix: options!.colorMatrix,
      fullRange: options!.fullRange === true,
    },
  });
}

const EAGAIN = -6;

function decodePacket(m: LibavModule, packet: Uint8Array, timestampUs: number, durationUs: number) {
  const ptr = m._dec_malloc(packet.length);
  heapOf(m).set(packet, ptr);
  const sent = m._dec_send(decoder, ptr, packet.length, 0);
  m._dec_free(ptr);
  if (sent < 0) throw new Error(`libavcodec rejected the packet (${sent})`);
  let status = m._dec_receive(decoder);
  if (status === EAGAIN) {
    // Intra essence: drain the one-frame delay, then reset for the next independent packet.
    m._dec_send(decoder, 0, 0, 0);
    status = m._dec_receive(decoder);
    m._dec_flush(decoder);
  }
  if (status !== 0) throw new Error(`libavcodec produced no frame (${status})`);
  return {
    frame: buildFrame(m, timestampUs, durationUs),
    interlaced: m._dec_interlaced(decoder) === 1,
    topFieldFirst: m._dec_tff(decoder) === 1,
  };
}

/** Long-GOP stream: send one packet, then emit every frame the decoder releases. */
function feedPacket(m: LibavModule, packet: Uint8Array | null, timestampUs: number): void {
  let ptr = 0;
  if (packet) {
    ptr = m._dec_malloc(packet.length);
    heapOf(m).set(packet, ptr);
  }
  const sent = m._dec_send(decoder, ptr, packet ? packet.length : 0, timestampUs);
  if (ptr) m._dec_free(ptr);
  if (sent < 0 && packet) throw new Error(`libavcodec rejected the packet (${sent})`);
  while (m._dec_receive(decoder) === 0) {
    const frame = buildFrame(m, m._dec_pts(decoder), options!.frameDurationUs);
    post({
      type: 'stream-frame',
      frame,
      interlaced: m._dec_interlaced(decoder) === 1,
      topFieldFirst: m._dec_tff(decoder) === 1,
    }, [frame as unknown as Transferable]);
  }
}

function post(message: LibavDecodeWorkerResponse, transfer: Transferable[] = []): void {
  (self as unknown as Worker).postMessage(message, transfer);
}

self.onmessage = async (event: MessageEvent<LibavDecodeWorkerRequest>) => {
  const request = event.data;
  try {
    if (request.type === 'open') {
      const requested = Math.max(1, Math.floor(request.threads ?? 1));
      const m = await loadModule(requested);
      if (decoder) m._dec_close(decoder);
      options = request;
      decoder = openDecoder(m, request.codec, request.description, Math.min(requested, moduleThreads));
      // The decoder reports what it runs: a codec without frame threading stays at 1.
      const threads = m._dec_threads?.(decoder) ?? 1;
      post({
        type: 'opened',
        threads,
        threadNote: threads < requested ? threadNote ?? `the ${request.codec} decoder runs ${threads} of ${requested} threads` : null,
      });
    } else if (request.type === 'decode') {
      if (!module || !decoder) throw new Error('libavcodec decoder is not open');
      const result = decodePacket(module, new Uint8Array(request.packet), request.timestampUs, request.durationUs);
      post({ type: 'frame', id: request.id, ...result }, [result.frame as unknown as Transferable]);
    } else if (request.type === 'feed') {
      if (!module || !decoder) throw new Error('libavcodec decoder is not open');
      feedPacket(module, new Uint8Array(request.packet), request.timestampUs);
      post({ type: 'fed' });
    } else if (request.type === 'drain') {
      if (!module || !decoder) throw new Error('libavcodec decoder is not open');
      feedPacket(module, null, 0);
      module._dec_flush(decoder);
      post({ type: 'drained', id: request.id });
    } else if (request.type === 'reset') {
      if (module && decoder) module._dec_flush(decoder);
    } else if (request.type === 'close') {
      if (module && decoder) module._dec_close(decoder);
      decoder = 0;
      self.close();
    }
  } catch (error) {
    post({
      type: 'error',
      id: request.type === 'decode' ? request.id : null,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
