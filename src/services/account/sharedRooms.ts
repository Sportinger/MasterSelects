/** A shared project connected on this device: note its room for the overview and seal it into the account. */
import type { RoomRecord } from '../collab/editorCollab';
import type { RepositorySession } from '../project/repository/RepositorySession';
import { noteProjectRoom } from '../project/projectRoomNotes';
import { useAccountStore } from '../../stores/accountStore';
import { sealKnownRooms } from './accountKey';
import { keepRoom } from './accountKeyStore';

export function noteSharedRoom(session: RepositorySession, record: RoomRecord): void {
  noteProjectRoom(session.descriptor.repositoryId, record);
  // Rooms in the local network never reach the server.
  if (record.lan !== undefined) return;
  const place = session.location.kind === 'opfs' ? 'browser' : 'folder';
  void keepRoom({ roomId: record.roomId, repositoryId: session.descriptor.repositoryId, ...(record.key ? { key: record.key } : {}), sharedByMe: typeof record.sharedOn === 'string', place })
    .then(() => {
      const { session: account, user } = useAccountStore.getState();
      return account?.authenticated && user?.id ? sealKnownRooms(user.id) : undefined;
    })
    .catch(() => undefined);
}
