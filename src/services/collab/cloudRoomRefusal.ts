import type { CollabMessage } from '../../stores/collabStore';

/**
 * What a person reads when the room refused to move into the cloud: without the server's flag only a paid
 * "Keep in the cloud" opens it, so the notice says where to switch that on when this server offers it.
 */
export function cloudRoomRefusal(cloudStorageOffered: boolean, tooLarge = false): Pick<CollabMessage, 'text' | 'detail'> {
  if (tooLarge)
    return {
      text: 'This project is too large for the always-on cloud room.',
      detail: 'It stays shared between the devices as before. Nothing was uploaded.',
    };
  return {
    text: 'The always-on cloud room is not available for this project.',
    ...(cloudStorageOffered ? { detail: 'Someone who manages it can switch on Keep in the cloud in People in this project.' } : {}),
  };
}
