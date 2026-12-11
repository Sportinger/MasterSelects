/**
 * Which room a project on this device belongs to, for the project overview (docs/Features/Project-Overview.md).
 * The room record lives inside each project; this small map lets the overview match rows without opening them.
 */
const NOTES_KEY = 'ms-project-rooms';
const MAX_NOTES = 200;

export interface ProjectRoomNote {
  roomId: string;
  /** The project was shared from this device (its room record names the origin it was shared on). */
  sharedByMe: boolean;
  /** A room in the local network: never on the server, so never in the account's list. */
  network: boolean;
  seenAt: number;
}

function storage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; }
}

function isNote(value: unknown): value is ProjectRoomNote {
  const note = value as Partial<ProjectRoomNote> | null;
  return !!note && typeof note.roomId === 'string' && typeof note.sharedByMe === 'boolean' && typeof note.seenAt === 'number';
}

/** Repository id → room. */
export function readProjectRoomNotes(): Map<string, ProjectRoomNote> {
  try {
    const parsed = JSON.parse(storage()?.getItem(NOTES_KEY) ?? '{}') as Record<string, unknown>;
    return new Map(Object.entries(parsed).filter((entry): entry is [string, ProjectRoomNote] => isNote(entry[1]))
      .map(([id, note]) => [id, { ...note, network: note.network === true }]));
  } catch { return new Map(); }
}

export function noteProjectRoom(repositoryId: string, room: { roomId: string; sharedOn?: string; lan?: unknown }, now = Date.now()): void {
  const notes = readProjectRoomNotes();
  notes.set(repositoryId, { roomId: room.roomId, sharedByMe: typeof room.sharedOn === 'string', network: room.lan !== undefined, seenAt: now });
  const kept = [...notes.entries()].toSorted((left, right) => right[1].seenAt - left[1].seenAt).slice(0, MAX_NOTES);
  try { storage()?.setItem(NOTES_KEY, JSON.stringify(Object.fromEntries(kept))); } catch { /* full or blocked: the overview shows less */ }
}
