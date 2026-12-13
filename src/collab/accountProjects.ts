/** Shared between the server route (functions/api/collab/projects.ts) and the project overview. */
import type { SealedRecord } from './accountKeyFormat';
import type { CollabRole } from './protocol';

/** A shared project of the signed-in account, as the server knows it: no name, only the room and its state. */
export interface AccountProject {
  roomId: string;
  /** This account's role in the room; null only for a room it still pays for after leaving it. */
  role: CollabRole | null;
  /** This account opened the room: it shared the project. */
  created: boolean;
  /** People and assistants in the room; null when the room did not say. */
  members: number | null;
  /** When this account last came through the door of the room (ISO). */
  lastSeenAt: string | null;
  cloud: AccountProjectCloud | null;
  /** Name, room key and the like, sealed in the browser under the account key; null until a device sealed it. */
  sealed?: SealedRecord | null;
}
export interface AccountProjectCloud {
  tier: 'project' | 'edit' | 'originals';
  payer: 'you' | 'someone';
  /** Highest measured size (bytes) the charge follows. */
  bytes: number;
  standing: 'paid' | 'warning' | 'grace' | 'read-only' | 'deletion-due';
  /** Originals still going up. */
  uploading: number;
  locked: boolean;
}
export interface AccountProjectsAnswer {
  /** False where this server offers no sharing: the overview then shows only this device's projects. */
  available: boolean;
  projects: AccountProject[];
  /** The account key the sealed entries are under; null while none was set (docs/Features/Project-Overview.md, Account key). */
  kid?: string | null;
}
