// DXV export: the DXV 3 DXT1 ("normal quality", no alpha) codec of the shared
// texture export runner. BC1 blocks come from HAP's WebGPU/CPU encoder; DXV
// workers pad them to 16x16 and pack them like FFmpeg's dxv encoder.

import { DXV_WRITE_FOURCC } from '../../../services/dxv/core/formats';
import { DxvEncodeWorkerPool } from '../../../services/dxv/export/dxvEncodeWorkerPool';
import {
  runTextureExport,
  type TextureExportCodec,
  type TextureExportRunnerInput,
  type TextureExportRunnerResult,
} from './textureExportRunner';

export function dxvExportCodec(width: number, height: number): TextureExportCodec {
  return {
    label: 'DXV',
    variant: 'dxt1',
    runtimeExportKind: 'dxv-video',
    blockFormat: 'bc1',
    movie: { videoFourCC: DXV_WRITE_FOURCC, depth: 24, compressorName: 'DXV 3' },
    createPool() {
      const pool = new DxvEncodeWorkerPool();
      return {
        workerCount: pool.workerCount,
        packBlocks: (blocks) => pool.packBlocks(blocks, width, height),
        encodeAndPack: (pixels, w, h) => pool.encodeAndPack(pixels, w, h),
        dispose: () => pool.dispose(),
      };
    },
  };
}

export function runDxvExport(input: TextureExportRunnerInput): Promise<TextureExportRunnerResult | null> {
  // DXV normal quality has no alpha channel: always flatten.
  return runTextureExport({ ...input, includeAlpha: false }, dxvExportCodec(input.width, input.height));
}
