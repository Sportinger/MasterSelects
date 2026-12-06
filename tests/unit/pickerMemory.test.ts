import { beforeEach, describe, expect, it } from 'vitest';
import {
  MEDIA_FALLBACK_PICKER_ID,
  isValidPickerId,
  mediaPickerStart,
  newProjectFolderPickerId,
  projectMediaPickerId,
  projectPickerId,
  rememberPickerIdUsed,
  savedFolderHint,
  wasPickerIdUsed,
} from '../../src/services/project/pickerMemory';

beforeEach(() => localStorage.clear());

describe('per-project picker ids', () => {
  it('derives a stable id that Chrome accepts (at most 32 of [A-Za-z0-9_-])', () => {
    const identities = [
      '3f0c6c1e-2d5b-4a8e-9c1f-7b2a4d6e8f01', 'frida', '', ' ', 'ä/ö\\ü — 🎬', 'x'.repeat(5000),
      ...Array.from({ length: 200 }, (_, index) => `repository-${index}`),
    ];
    for (const identity of identities) {
      for (const kind of ['project', 'media'] as const) {
        const id = projectPickerId(kind, identity);
        expect(id, identity).toMatch(/^[A-Za-z0-9_-]{1,32}$/);
        expect(isValidPickerId(id)).toBe(true);
        expect(projectPickerId(kind, identity), 'same identity, same id').toBe(id);
      }
    }
  });

  it('keeps projects and purposes apart', () => {
    const ids = new Set(Array.from({ length: 500 }, (_, index) => projectPickerId('project', `repository-${index}`)));
    expect(ids.size).toBe(500);
    expect(projectPickerId('project', 'frida')).not.toBe(projectPickerId('media', 'frida'));
    expect(projectPickerId('project', 'frida')).toMatch(/^ms-p-/);
    expect(projectPickerId('media', 'frida')).toMatch(/^ms-m-/);
  });

  it('gives every new project its own folder id', () => {
    const first = newProjectFolderPickerId();
    expect(isValidPickerId(first)).toBe(true);
    expect(first).toMatch(/^ms-p-/);
    expect(newProjectFolderPickerId()).not.toBe(first);
  });

  it('shares the media id along a Save As lineage and falls back without a repository', () => {
    const original = projectMediaPickerId({ lineageId: 'lineage-frida', repositoryId: 'repo-1' });
    expect(projectMediaPickerId({ lineageId: 'lineage-frida', repositoryId: 'repo-2' })).toBe(original);
    expect(projectMediaPickerId({ lineageId: 'lineage-ute', repositoryId: 'repo-3' })).not.toBe(original);
    expect(projectMediaPickerId({ repositoryId: 'repo-1' })).toBe(projectPickerId('media', 'repo-1'));
    expect(projectMediaPickerId(null)).toBe(MEDIA_FALLBACK_PICKER_ID);
    expect(projectMediaPickerId({})).toBe(MEDIA_FALLBACK_PICKER_ID);
  });

  it('records finished picks, newest first, and ignores ids Chrome would reject', () => {
    expect(wasPickerIdUsed('ms-m-a')).toBe(false);
    rememberPickerIdUsed('ms-m-a');
    rememberPickerIdUsed(undefined);
    rememberPickerIdUsed('not valid!');
    rememberPickerIdUsed('x'.repeat(33));
    expect(wasPickerIdUsed('ms-m-a')).toBe(true);
    expect(JSON.parse(localStorage.getItem('ms-picker-ids-used')!)).toEqual(['ms-m-a']);
    for (let index = 0; index < 70; index += 1) rememberPickerIdUsed(`ms-m-${index}`);
    const stored = JSON.parse(localStorage.getItem('ms-picker-ids-used')!) as string[];
    expect(stored).toHaveLength(64);
    expect(stored[0]).toBe('ms-m-69');
    expect(wasPickerIdUsed('ms-m-a')).toBe(false);
  });
});

describe('media picker start folder', () => {
  const projectFolder = { kind: 'directory', name: 'frida' } as FileSystemDirectoryHandle;
  const remembered = { kind: 'directory', name: 'venue' } as FileSystemDirectoryHandle;
  const id = projectPickerId('media', 'lineage-frida');

  it('starts in a remembered media folder, which wins over everything else', () => {
    expect(mediaPickerStart({ id, remembered, projectFolder })).toEqual({ id, startIn: remembered });
    rememberPickerIdUsed(id);
    expect(mediaPickerStart({ id, remembered, projectFolder })).toEqual({ id, startIn: remembered });
  });

  it('starts a never relinked project in its own folder, not where another project picked last', () => {
    expect(mediaPickerStart({ id, remembered: null, projectFolder })).toEqual({ id, startIn: projectFolder });
  });

  it('leaves the start to the id once it was used, because a startIn handle would override its memory', () => {
    rememberPickerIdUsed(id);
    expect(mediaPickerStart({ id, remembered: null, projectFolder })).toEqual({ id });
  });

  it('uses only the id without a project folder (browser-storage projects)', () => {
    expect(mediaPickerStart({ id, remembered: undefined, projectFolder: null })).toEqual({ id });
  });
});

describe('saved folder hint', () => {
  const roots = [{ id: 'root-venue', name: 'venue' }, { id: 'root-ute', name: 'Originale' }];

  it('names the saved file and its source folder', () => {
    expect(savedFolderHint([
      { sourceRootId: 'root-unknown', sourceRelativePath: 'lost.mov' },
      { sourceRootId: 'root-venue' },
      { sourceRootId: 'root-venue', sourceRelativePath: 'halle_raum.glb' },
    ], roots)).toEqual({ path: 'halle_raum.glb', folderName: 'venue' });
  });

  it('normalizes the saved path and gives nothing without saved data', () => {
    expect(savedFolderHint([{ sourceRootId: 'root-ute', sourceRelativePath: '\\renders\\shot 1.mov' }], roots))
      .toEqual({ path: 'renders/shot 1.mov', folderName: 'Originale' });
    expect(savedFolderHint([{ sourceRootId: 'root-venue', sourceRelativePath: 'a.glb' }], [])).toBeNull();
    expect(savedFolderHint([], roots)).toBeNull();
  });
});
