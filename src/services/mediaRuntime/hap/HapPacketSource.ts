// Range-backed Mediabunny demux for HAP MOV/MP4 sources: the shared texture
// codec packet source with the HAP FourCC family. Decode happens in the HAP
// frame provider.

import {
  getHapVideoFourCC,
  type HapVideoFourCC,
} from '../../hap/hapCodecIdentity';
import {
  TexturePacketSource,
  type TexturePacket,
  type TexturePacketReader,
  type TexturePacketSourceMetadata,
} from '../codec/TexturePacketSource';

export type HapPacket = TexturePacket;
export type HapPacketSourceMetadata = TexturePacketSourceMetadata<HapVideoFourCC>;
export type HapPacketReader = TexturePacketReader<HapVideoFourCC>;

const HAP_FAMILY = { label: 'HAP', fourCC: getHapVideoFourCC };

export const HapPacketSource = {
  create(file: File, expectedFourCC?: HapVideoFourCC): Promise<HapPacketReader> {
    return TexturePacketSource.open(file, HAP_FAMILY, expectedFourCC);
  },
};
