import { hasCollabFeature, useCollabStore } from '../../../stores/collabStore';
import { useMediaStore } from '../../../stores/mediaStore';
import { useTimelineStore } from '../../../stores/timeline';
import { usedMedia } from './usedMedia';
import { isStandIn } from '../../mediaRuntime/remoteFile';
import { mediaNeedsRelink } from '../../project/relinkMedia';
import { t } from '../../../i18n';

export interface RenderDevice { id: string; name: string }
type Room = ReturnType<typeof useCollabStore.getState>;
/** Computers that are here now and may work for this one: those of other people, and further ones of the same person. */
export function otherDevices({ room, member, deviceId }: Pick<Room, 'room' | 'member' | 'deviceId'>): RenderDevice[] {
  if (!hasCollabFeature('picture')) return [];
  return (room?.peers ?? []).flatMap(peer => {
    const person = room!.members.find(item => item.memberId === peer.memberId);
    return person && peer.deviceId !== deviceId && (person.role === 'edit' || person.role === 'manage') ? [{ id: peer.deviceId, name: person.memberId === member?.memberId ? t('Your other device') : t('{name}’s computer', { name: person.name }) }] : [];
  });
}
/** Where a video export runs; null: on this device. Without a choice it goes where the files are. */
export function resolveRenderDevice(state: Pick<Room, 'room' | 'member' | 'deviceId' | 'exportOn'> = useCollabStore.getState(), files = useMediaStore.getState().files, clips = useTimelineStore.getState().clips): string | null {
  const devices = otherDevices(state);
  if (state.exportOn) return devices.find(device => device.id === state.exportOn)?.id ?? null;
  const used = devices.length ? usedMedia(clips) : null;
  return used && files.some(file => used.has(file.id) && (mediaNeedsRelink(file) || isStandIn(file.file))) ? devices[0]?.id ?? null : null;
}
