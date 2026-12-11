/**
 * Rows of the project overview (docs/Features/Project-Overview.md): this device's recent projects joined with the shared
 * projects of the account. Pure, so the joining rules are tested without a browser.
 */
import type { SealedRoomEntry } from '../../../collab/accountKeyFormat';
import type { AccountProject } from '../../../collab/accountProjects';
import type { ProjectRoomNote } from '../../../services/project/projectRoomNotes';
import type { RecentProjectEntry } from '../../../services/project/recentProjects';

/** Not in the cloud, the edit only, with originals, originals going up, or a problem (read-only, due for deletion). */
export type OverviewCloud = 'none' | 'edit' | 'originals' | 'uploading' | 'problem';
/** All here, here but folder access must be allowed again, or not on this device. */
export type OverviewDevice = 'here' | 'access' | 'none';
/** Not shared, shared by this account, or shared with it by someone else. */
export type OverviewSharing = 'none' | 'mine' | 'theirs';
/** A month is unpaid, or the payer's credits run short soon. */
export type OverviewPayment = 'none' | 'low' | 'due';
export type OverviewGroup = 'all' | 'mine' | 'shared';

export interface OverviewRow {
  key: string;
  /** Null for a shared project this device has never opened and the account key did not reveal: the server knows no names. */
  name: string | null;
  lastOpenedAt: number | null;
  recent: RecentProjectEntry | null;
  roomId: string | null;
  /** A shared project not on this device that the account key lets this device join: its room key. */
  joinKey: string | null;
  cloud: OverviewCloud;
  device: OverviewDevice;
  sharing: OverviewSharing;
  payment: OverviewPayment;
  bytes: number | null;
}

/** Per recent entry id: whether its folders still have access (folder projects only). */
export type FolderAccess = ReadonlyMap<string, 'granted' | 'prompt'>;

function cloudOf(project: AccountProject | undefined): OverviewCloud {
  const cloud = project?.cloud;
  if (!cloud) return 'none';
  if (cloud.locked || cloud.standing === 'read-only' || cloud.standing === 'deletion-due') return 'problem';
  if (cloud.uploading > 0) return 'uploading';
  return cloud.tier === 'originals' ? 'originals' : 'edit';
}

function paymentOf(project: AccountProject | undefined): OverviewPayment {
  const standing = project?.cloud?.standing;
  if (standing === 'grace' || standing === 'read-only' || standing === 'deletion-due') return 'due';
  return standing === 'warning' && project?.cloud?.payer === 'you' ? 'low' : 'none';
}

function sharingOf(note: ProjectRoomNote | undefined, project: AccountProject | undefined, entry?: SealedRoomEntry): OverviewSharing {
  if (!note && !project) return 'none';
  if (project?.created || note?.sharedByMe || entry?.sharedByMe || project?.cloud?.payer === 'you') return 'mine';
  return 'theirs';
}

export function buildOverviewRows(
  recent: readonly RecentProjectEntry[],
  notes: ReadonlyMap<string, ProjectRoomNote>,
  account: readonly AccountProject[],
  access: FolderAccess = new Map(),
  /** Sealed entries this device opened with the account key, per room. */
  opened: ReadonlyMap<string, SealedRoomEntry> = new Map(),
): OverviewRow[] {
  const byRoom = new Map(account.map(project => [project.roomId, project]));
  const shown = new Set<string>();
  // `recent` keeps its order (orderRecentProjectsForChoice puts a temporary copy after its permanent project).
  const rows: OverviewRow[] = recent.map(entry => {
    const note = entry.repositoryId ? notes.get(entry.repositoryId) : undefined;
    const project = note ? byRoom.get(note.roomId) : undefined;
    if (note) shown.add(note.roomId);
    return {
      key: entry.id, name: entry.name, lastOpenedAt: entry.lastOpenedAt, recent: entry, roomId: note?.roomId ?? null, joinKey: null,
      cloud: cloudOf(project), device: access.get(entry.id) === 'prompt' ? 'access' : 'here',
      sharing: sharingOf(note, project), payment: paymentOf(project), bytes: project?.cloud?.bytes ?? null,
    };
  });
  // Shared projects of the account that are not on this device. Rooms in the local network never reach the server.
  const remote: OverviewRow[] = [];
  for (const project of account) {
    if (shown.has(project.roomId)) continue;
    const seen = project.lastSeenAt ? Date.parse(project.lastSeenAt) : NaN, entry = opened.get(project.roomId);
    remote.push({
      key: `room:${project.roomId}`, name: entry?.name ?? null, lastOpenedAt: Number.isFinite(seen) ? seen : null, recent: null, roomId: project.roomId,
      joinKey: entry?.key ?? null, cloud: cloudOf(project), device: 'none', sharing: sharingOf(undefined, project, entry), payment: paymentOf(project),
      bytes: project.cloud?.bytes ?? null,
    });
  }
  for (const row of remote.toSorted((left, right) => (right.lastOpenedAt ?? 0) - (left.lastOpenedAt ?? 0))) {
    const before = rows.findIndex(other => (other.lastOpenedAt ?? 0) < (row.lastOpenedAt ?? 0));
    rows.splice(before < 0 ? rows.length : before, 0, row);
  }
  return rows;
}

export function rowsInGroup(rows: readonly OverviewRow[], group: OverviewGroup): OverviewRow[] {
  if (group === 'all') return [...rows];
  return rows.filter(row => (row.sharing === 'theirs') === (group === 'shared'));
}
