import type { ExportFrameCapture } from '../../../engine/render/contracts/exportRenderSession';
import type {
  ExportRenderSessionImpl,
  ExportRenderSessionOptions,
} from '../../../engine/export/ExportRenderSessionImpl';

export interface RunnerImageFormatOption {
  id: string;
  label: string;
  mimeType: string;
  supportsAlpha: boolean;
  lossless: boolean;
}

/**
 * Whether an export writes alpha. GIF follows its own Transparency switch (the
 * video codec picked elsewhere in the panel has nothing to do with it); every
 * other format keeps alpha only where it was asked for and is supported.
 */
export function exportKeepsAlpha(target: { gif: boolean; includeAlpha: boolean; gifTransparency?: boolean }): boolean {
  return target.gif ? target.gifTransparency !== false : target.includeAlpha;
}

/**
 * The export readback is the compositor's accumulator: colour premultiplied by
 * alpha, i.e. colour over black. Formats that keep alpha (PNG, HAP Alpha,
 * ProRes 4444, FFV1, UT Video, DXV with alpha) store straight colour, and the
 * image encoders matte straight colour over black themselves, so this turns the
 * readback straight in place. Opaque pixels stay bit for bit; alpha 0 becomes
 * transparent black.
 */
export function straightenExportAlpha<T extends Uint8Array | Uint8ClampedArray>(pixels: T): T {
  for (let index = 0; index < pixels.length; index += 4) {
    const alpha = pixels[index + 3];
    if (alpha === 255) continue;
    for (let channel = index; channel < index + 3; channel++) {
      pixels[channel] = alpha === 0 ? 0 : Math.min(255, Math.floor((pixels[channel] * 255 + (alpha >> 1)) / alpha));
    }
  }
  return pixels;
}

/**
 * GIF keeps one bit of alpha. Decide it per pixel before the palette is built
 * (as the encoder's threshold does: at or below it is transparent), so a
 * see-through pixel cannot snap to an opaque palette entry: transparent pixels
 * become transparent black, the rest straight colour at full alpha.
 */
export function applyGifOneBitAlpha(pixels: Uint8Array, threshold: number): Uint8Array {
  straightenExportAlpha(pixels);
  for (let index = 3; index < pixels.length; index += 4) {
    if (pixels[index] > threshold) {
      pixels[index] = 255;
    } else {
      pixels[index - 3] = pixels[index - 2] = pixels[index - 1] = pixels[index] = 0;
    }
  }
  return pixels;
}

export function forceOpaqueAlpha(pixels: Uint8Array): Uint8Array {
  for (let index = 3; index < pixels.length; index += 4) {
    pixels[index] = 255;
  }
  return pixels;
}

export interface ExportRenderSessionRef {
  current: ExportRenderSessionImpl | null;
}

export type ExportRenderSessionFactory = (
  options: Omit<ExportRenderSessionOptions, 'compositionId'>,
) => ExportRenderSessionImpl;

export function attachRenderSession(
  sessionRef: ExportRenderSessionRef,
  session: ExportRenderSessionImpl,
): void {
  sessionRef.current = session;
}

export function disposeRenderSession(
  sessionRef: ExportRenderSessionRef,
  session: ExportRenderSessionImpl | null,
): null {
  if (!session) {
    return null;
  }

  session.dispose();
  if (sessionRef.current === session) {
    sessionRef.current = null;
  }

  return null;
}

export function getReadbackPixels(capture: ExportFrameCapture): Uint8ClampedArray {
  if (capture.kind === 'rgba-pixels') {
    return capture.pixels;
  }

  capture.frame.close();
  throw new Error('Failed to read frame from GPU');
}

export async function encodeImageDataToBlob(
  imageData: ImageData,
  format: RunnerImageFormatOption,
  quality: number,
): Promise<Blob> {
  if (format.id === 'bmp') {
    return encodeBmp(imageData);
  }

  const canvas = document.createElement('canvas');
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create canvas context');
  }

  ctx.putImageData(imageData, 0, 0);
  if (!format.supportsAlpha) {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return canvasToBlob(
    canvas,
    format.mimeType,
    format.lossless ? undefined : quality,
  );
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
        return;
      }
      reject(new Error(`Failed to export ${type}`));
    }, type, quality);
  });
}

function encodeBmp(imageData: ImageData): Blob {
  const { width, height, data } = imageData;
  const rowStride = width * 3;
  const rowPadding = (4 - (rowStride % 4)) % 4;
  const paddedRowStride = rowStride + rowPadding;
  const pixelArraySize = paddedRowStride * height;
  const fileSize = 54 + pixelArraySize;
  const buffer = new ArrayBuffer(fileSize);
  const view = new DataView(buffer);

  view.setUint8(0, 0x42);
  view.setUint8(1, 0x4d);
  view.setUint32(2, fileSize, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(34, pixelArraySize, true);
  view.setInt32(38, 2835, true);
  view.setInt32(42, 2835, true);

  let offset = 54;
  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      const pixelOffset = (y * width + x) * 4;
      // BMP has no alpha: matte the straight colour over black, like the canvas formats.
      const alpha = data[pixelOffset + 3];
      view.setUint8(offset++, Math.round((data[pixelOffset + 2] * alpha) / 255));
      view.setUint8(offset++, Math.round((data[pixelOffset + 1] * alpha) / 255));
      view.setUint8(offset++, Math.round((data[pixelOffset] * alpha) / 255));
    }
    offset += rowPadding;
  }

  return new Blob([buffer], { type: 'image/bmp' });
}
