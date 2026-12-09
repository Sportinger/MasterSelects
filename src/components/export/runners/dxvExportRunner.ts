// DXV export: the DXV 3 "normal quality" codecs of the shared texture export
// runner. DXT1 (no alpha) from BC1 blocks, packed like FFmpeg's dxv encoder;
// DXT5 (alpha) from BC3 blocks with premultiplied colour. The blocks come from
// HAP's WebGPU/CPU encoder; DXV workers pad them to 16x16 and pack them.

import { DXV_WRITE_FOURCC } from '../../../services/dxv/core/formats';
import { DxvEncodeWorkerPool } from '../../../services/dxv/export/dxvEncodeWorkerPool';
import {
  runTextureExport,
  type TextureExportCodec,
  type TextureExportRunnerInput,
  type TextureExportRunnerResult,
} from './textureExportRunner';

export function dxvExportCodec(width: number, height: number, alpha: boolean): TextureExportCodec {
  const format = alpha ? 'dxt5' : 'dxt1';
  return {
    label: 'DXV',
    variant: format,
    runtimeExportKind: 'dxv-video',
    blockFormat: alpha ? 'bc3-premultiplied' : 'bc1',
    movie: { videoFourCC: DXV_WRITE_FOURCC, depth: alpha ? 32 : 24, compressorName: 'DXV 3' },
    createPool() {
      const pool = new DxvEncodeWorkerPool(format);
      return {
        workerCount: pool.workerCount,
        packBlocks: (blocks) => pool.packBlocks(blocks, width, height),
        encodeAndPack: (pixels, w, h) => pool.encodeAndPack(pixels, w, h),
        dispose: () => pool.dispose(),
      };
    },
  };
}

/** With `includeAlpha` DXT5 (straight alpha in, premultiplied in the file), otherwise DXT1 on an opaque picture. */
export function runDxvExport(input: TextureExportRunnerInput): Promise<TextureExportRunnerResult | null> {
  return runTextureExport(input, dxvExportCodec(input.width, input.height, input.includeAlpha));
}
