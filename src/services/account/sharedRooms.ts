/** A shared project connected on this device: note its room for the overview and seal it into the account. */
import type { RoomRecord } from '../collab/editorCollab';
import type { RepositorySession } from '../project/repository/RepositorySession';
import { noteProjectRoom } from '../project/projectRoomNotes';
import { sealKnownRooms } from './accountKey';
import { keepRoom } from './accountKeyStore';

export function noteSharedRoom(session: RepositorySession, record: RoomRecord): void {
  noteProjectRoom(session.descriptor.repositoryId, record);
  // Rooms in the local network never reach the server.
  if (record.lan !== undefined) return;
  const place = session.location.kind === 'opfs' ? 'browser' : 'folder';
  void keepRoom({ roomId: record.roomId, repositoryId: session.descriptor.repositoryId, ...(record.key ? { key: record.key } : {}), sharedByMe: typeof record.sharedOn === 'string', place })
    // Signed out, or no account key on this device: the server or the key store says so and nothing goes up.
    .then(() => sealKnownRooms())
    .catch(() => undefined);
}
