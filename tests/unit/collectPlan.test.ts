import { describe, expect, it } from 'vitest';
import { planCollect, safeFileName, type CollectSourceItem } from '../../src/services/project/gather/collect/collectPlan';

const identity = (seed: string, length = 100) => ({ hash: `sha256:${seed.padEnd(64, '0')}`, length });
function item(overrides: Partial<CollectSourceItem> & Pick<CollectSourceItem, 'mediaId'>): CollectSourceItem {
  return { name: `${overrides.mediaId}.mov`, fileName: `${overrides.mediaId}.mov`, type: 'video', folderPath: [], bytes: 100,
    identity: identity(overrides.mediaId), location: 'outside', sourceKey: `/footage/${overrides.mediaId}.mov`, sourceLabel: `/footage/${overrides.mediaId}.mov`, ...overrides };
}
const base = { structure: 'panel', rename: false, mode: 'move', mediaFolder: 'Raw', includeProjectFiles: false } as const;

describe('collect plan', () => {
  it('mirrors the Media panel folders, or sorts by type', () => {
    const items = [item({ mediaId: 'a', folderPath: ['Shoot', 'Day 1'] }), item({ mediaId: 'b', type: 'audio', fileName: 'b.wav' }), item({ mediaId: 'c', type: 'gaussian-splat', fileName: 'c.ply' }), item({ mediaId: 'd', type: 'lottie', fileName: 'd.json' })];
    expect(planCollect(items, base).entries.map(entry => entry.target)).toEqual(['Raw/Shoot/Day 1/a.mov', 'Raw/b.wav', 'Raw/c.ply', 'Raw/d.json']);
    expect(planCollect(items, { ...base, structure: 'type' }).entries.map(entry => entry.target)).toEqual(['Raw/Video/a.mov', 'Raw/Audio/b.wav', 'Raw/3D/c.ply', 'Raw/Other/d.json']);
  });

  it('renames after the panel name only on request and adds " (2)" on a clash, also with existing files', () => {
    const items = [item({ mediaId: 'a', name: 'Interview', fileName: 'C0001.MP4' }), item({ mediaId: 'b', name: 'Interview', fileName: 'C0002.MP4' }), item({ mediaId: 'c', name: 'Wide.mp4', fileName: 'C0003.mp4' })];
    const plan = planCollect(items, { ...base, rename: true, existingPaths: new Set(['Raw/interview.mp4']) });
    expect(plan.entries.map(entry => entry.target)).toEqual(['Raw/Interview (2).mp4', 'Raw/Interview (3).mp4', 'Raw/Wide.mp4']);
    expect(plan.renamed).toBe(3);
    expect(planCollect(items, base).entries.map(entry => entry.target)).toEqual(['Raw/C0001.MP4', 'Raw/C0002.MP4', 'Raw/C0003.mp4']);
  });

  it('collects one file used by two media items once, and the same content in two files once', () => {
    const plan = planCollect([
      item({ mediaId: 'a' }), item({ mediaId: 'a2', sourceKey: '/footage/a.mov', name: 'a copy', identity: identity('a') }),
      item({ mediaId: 'b', identity: identity('same') }), item({ mediaId: 'b2', identity: identity('same'), sourceKey: '/elsewhere/b.mov' }),
    ], base);
    expect(plan.entries).toHaveLength(2);
    expect(plan.entries[0]!.mediaIds).toEqual(['a', 'a2']);
    expect(plan.entries[1]!.mediaIds).toEqual(['b', 'b2']);
    expect(plan.skipped).toEqual([{ mediaId: 'b2', name: 'b2.mov', reason: 'Same content as another file; it uses that copy and its own file stays.' }]);
    expect(plan.bytes).toBe(200);
  });

  it('copies instead of moving what must stay, and says why; skips what cannot be had', () => {
    const plan = planCollect([
      item({ mediaId: 'remote', location: 'remote', sourceKey: null }), item({ mediaId: 'shared', keepSource: 'Another project uses it.' }),
      item({ mediaId: 'gone', location: 'missing', identity: null }), item({ mediaId: 'inside', location: 'project-folder', projectPath: 'Raw/inside.mov' }),
    ], base);
    expect(plan.entries.map(entry => [entry.mediaIds[0], entry.action, entry.keepReason])).toEqual([
      ['remote', 'copy', expect.stringContaining('another device')], ['shared', 'copy', 'Another project uses it.'],
    ]);
    expect(plan.skipped.map(entry => entry.mediaId)).toEqual(['gone', 'inside']);
    expect(planCollect([item({ mediaId: 'x' })], { ...base, mode: 'copy' }).entries[0]).toMatchObject({ action: 'copy' });
  });

  it('re-sorts files inside the project only on request and leaves those already in place', () => {
    const items = [item({ mediaId: 'placed', location: 'project-folder', projectPath: 'Raw/Video/placed.mov' }), item({ mediaId: 'loose', location: 'project-folder', projectPath: 'loose.mov' })];
    const plan = planCollect(items, { ...base, structure: 'type', includeProjectFiles: true });
    expect(plan.entries.map(entry => entry.target)).toEqual(['Raw/Video/loose.mov']);
    expect(plan.skipped).toEqual([{ mediaId: 'placed', name: 'placed.mov', reason: 'Already in its place.' }]);
  });

  it('makes file names safe on every system', () => {
    expect(safeFileName('a/b:c*?.mov')).toBe('a b c .mov');
    expect(safeFileName('con.mp4')).toBe('_con.mp4');
    expect(safeFileName('  ...  ')).toBe('Media');
    expect(safeFileName('clip. ')).toBe('clip');
  });
});
