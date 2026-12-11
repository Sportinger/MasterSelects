import { describe, expect, it } from 'vitest';
import type { AccountProject } from '../../src/collab/accountProjects';
import { buildOverviewRows, rowsInGroup } from '../../src/components/common/projectOverview/projectOverviewModel';
import type { ProjectRoomNote } from '../../src/services/project/projectRoomNotes';
import type { RecentProjectEntry } from '../../src/services/project/recentProjects';

const HOUR = 3_600_000, NOW = Date.parse('2026-12-11T12:00:00Z');
const recent = (id: string, hoursAgo: number, repositoryId?: string, backend: RecentProjectEntry['backend'] = 'fsa'): RecentProjectEntry =>
  ({ id, name: `Project ${id}`, backend, lastOpenedAt: NOW - hoursAgo * HOUR, handleKey: `recentProject:${id}`, ...(repositoryId ? { repositoryId } : {}) });
const note = (roomId: string, sharedByMe: boolean): ProjectRoomNote => ({ roomId, sharedByMe, network: false, seenAt: NOW });
const room = (roomId: string, extra: Partial<AccountProject> = {}): AccountProject =>
  ({ roomId, role: 'edit', created: false, members: 2, lastSeenAt: null, cloud: null, ...extra });
const cloud = (extra: Partial<NonNullable<AccountProject['cloud']>> = {}): NonNullable<AccountProject['cloud']> =>
  ({ tier: 'edit', payer: 'you', bytes: 5e9, standing: 'paid', uploading: 0, locked: false, ...extra });

describe('project overview rows', () => {
  it('joins a recent project with its room and the account state of that room', () => {
    const rows = buildOverviewRows([recent('a', 1, 'repo-a')], new Map([['repo-a', note('room-a', true)]]),
      [room('room-a', { created: true, cloud: cloud({ tier: 'originals' }) })]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: 'Project a', roomId: 'room-a', cloud: 'originals', device: 'here', sharing: 'mine', payment: 'none', bytes: 5e9 });
  });

  it('lists shared projects of the account that are not on this device, by when they were last used, without a name', () => {
    const rows = buildOverviewRows([recent('a', 1), recent('b', 48)], new Map(),
      [room('room-x', { lastSeenAt: new Date(NOW - 5 * HOUR).toISOString(), cloud: cloud({ payer: 'someone' }) })]);
    expect(rows.map(row => row.key)).toEqual(['a', 'room:room-x', 'b']);
    expect(rows[1]).toMatchObject({ name: null, recent: null, device: 'none', sharing: 'theirs', cloud: 'edit' });
  });

  it('keeps the given order of local projects (a temporary copy after its permanent project)', () => {
    const rows = buildOverviewRows([recent('folder', 2), recent('temporary', 1, undefined, 'opfs')], new Map(), []);
    expect(rows.map(row => row.key)).toEqual(['folder', 'temporary']);
  });

  it('says when folder access must be allowed again', () => {
    const rows = buildOverviewRows([recent('a', 1), recent('b', 2)], new Map(), [], new Map([['a', 'prompt'], ['b', 'granted']]));
    expect(rows.map(row => row.device)).toEqual(['access', 'here']);
  });

  it('shows uploads, problems and payment from the cloud state', () => {
    const states = [
      cloud({ uploading: 2 }), cloud({ locked: true }), cloud({ standing: 'grace' }), cloud({ standing: 'warning' }), cloud({ standing: 'warning', payer: 'someone' }),
    ];
    const rows = buildOverviewRows([], new Map(), states.map((state, index) => room(`r${index}`, { lastSeenAt: new Date(NOW - index * HOUR).toISOString(), cloud: state })));
    expect(rows.map(row => [row.cloud, row.payment])).toEqual([
      ['uploading', 'none'], ['problem', 'none'], ['edit', 'due'], ['edit', 'low'], ['edit', 'none'],
    ]);
  });

  it('names a shared project from its entry opened with the account key and offers to join it', () => {
    const rows = buildOverviewRows([], new Map(), [room('room-x')], new Map(),
      new Map([['room-x', { name: 'Hamlet', key: 'room-key', sharedByMe: true, updatedAt: 1 }]]));
    expect(rows[0]).toMatchObject({ name: 'Hamlet', joinKey: 'room-key', device: 'none', sharing: 'mine' });
    expect(buildOverviewRows([], new Map(), [room('room-x')])[0]).toMatchObject({ name: null, joinKey: null });
  });

  it('groups own and shared-with-me projects', () => {
    const rows = buildOverviewRows([recent('own', 1), recent('joined', 2, 'repo-j')], new Map([['repo-j', note('room-j', false)]]), [room('room-j')]);
    expect(rowsInGroup(rows, 'mine').map(row => row.key)).toEqual(['own']);
    expect(rowsInGroup(rows, 'shared').map(row => row.key)).toEqual(['joined']);
    expect(rowsInGroup(rows, 'all')).toHaveLength(2);
  });
});
