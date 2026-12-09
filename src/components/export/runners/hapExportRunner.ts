// HAP export: the HAP codec of the shared texture export runner. BC blocks are
// Snappy-packaged into HAP frames by HapEncodeWorkerPool.

import {
  hapContainerFourCC,
  hapVariantHasAlpha,
  type HapEncodeVariant,
} from '../../../services/hap/hapCodecIdentity';
import type { HapTextureEncodeFormat } from '../../../services/hap/dxtEncodeCpu';
import { HapEncodeWorkerPool } from '../../../services/hap/hapEncodeWorkerPool';
import {
  HAP_FORMAT_RGBA_DXT5,
  HAP_FORMAT_RGB_DXT1,
  HAP_FORMAT_YCOCG_DXT5,
  type HapTextureFormatNibble,
} from '../../../services/hap/hapFrame';
import {
  runTextureExport,
  type TextureExportCodec,
  type TextureExportRunnerInput,
  type TextureExportRunnerResult,
} from './textureExportRunner';

export interface HapExportRunnerInput extends TextureExportRunnerInput {
  hapFormat: HapEncodeVariant;
}

export type HapExportRunnerResult = TextureExportRunnerResult;

function variantEncodeFormat(variant: HapEncodeVariant): HapTextureEncodeFormat {
  switch (variant) {
    case 'hap': return 'bc1';
    case 'hap_alpha': return 'bc3';
    case 'hap_q': return 'ycocg-bc3';
  }
}

function variantFormatNibble(variant: HapEncodeVariant): HapTextureFormatNibble {
  switch (variant) {
    case 'hap': return HAP_FORMAT_RGB_DXT1;
    case 'hap_alpha': return HAP_FORMAT_RGBA_DXT5;
    case 'hap_q': return HAP_FORMAT_YCOCG_DXT5;
  }
}

/** Chunked frames let players decode one frame on several threads. */
function autoChunkCount(textureBytes: number): number {
  return Math.max(1, Math.min(16, Math.ceil(textureBytes / (1 << 20))));
}

export function hapExportCodec(variant: HapEncodeVariant): TextureExportCodec {
  const blockFormat = variantEncodeFormat(variant);
  const formatNibble = variantFormatNibble(variant);
  return {
    label: 'HAP',
    variant,
    runtimeExportKind: 'hap-video',
    blockFormat,
    movie: {
      videoFourCC: hapContainerFourCC(variant),
      depth: hapVariantHasAlpha(variant) ? 32 : 24,
    },
    createPool() {
      const pool = new HapEncodeWorkerPool();
      return {
        workerCount: pool.workerCount,
        packBlocks: (blocks) => pool.packFrame(blocks, formatNibble, autoChunkCount(blocks.length)),
        encodeAndPack: (pixels, width, height) => {
          const textureBytes = width * height * (blockFormat === 'bc1' ? 0.5 : 1);
          return pool.encodeAndPackFrame(
            pixels, width, height, blockFormat, formatNibble, autoChunkCount(textureBytes),
          );
        },
        dispose: () => pool.dispose(),
      };
    },
  };
}

export function runHapExport(input: HapExportRunnerInput): Promise<HapExportRunnerResult | null> {
  return runTextureExport(input, hapExportCodec(input.hapFormat));
}
