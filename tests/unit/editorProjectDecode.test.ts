import { describe, expect, it } from 'vitest';
import type { ProjectFile } from '../../src/services/project/types/project.types';
import { decodeProjectDomains, encodeProjectDomains } from '../../src/services/project/repository/domains/projectDomains';
import { entityKey } from '../../src/services/project/repository/domains/jsonBoundary';
import {
  captureEditorProjectDomains,
  decodeEditorProject,
} from '../../src/services/project/repository/transaction/editorRepositorySession';

function project(): ProjectFile {
  return {
    version: 1, name: 'Rescue me', createdAt: '2026-12-09', updatedAt: 'save-1',
    settings: { width: 1920, height: 1080, frameRate: 25, sampleRate: 48000 },
    media: [{ id: 'source', name: 'source.mp4', type: 'video', sourcePath: 'C:/media/source.mp4', fileHash: 'quick', hasProxy: false, folderId: null, importedAt: '2026-12-09' }],
    folders: [], activeCompositionId: 'one', openCompositionIds: ['one'], expandedFolderIds: [],
    compositions: [{ id: 'one', name: 'one', width: 1920, height: 1080, frameRate: 25, duration: 10, backgroundColor: '#000', folderId: null,
      tracks: [{ id: 'video', name: 'Video', type: 'video', height: 70, locked: false, visible: true, muted: false, solo: false }],
      clips: [], markers: [] }],
  } as unknown as ProjectFile;
}

/** Stored entities as a verified import leaves them: the media value carries the repository's source proof. */
function storedWithSourceProof() {
  const encoded = encodeProjectDomains(project());
  const key = entityKey('media', 'project', 'source');
  const media = encoded.entities.get(key)!;
  const proof = { identityStatus: 'verified', contentHash: `sha256:${'a'.repeat(64)}`, byteLength: 1234 };
  encoded.entities.set(key, { ...media, value: { ...(media.value as Record<string, unknown>), $sourceIdentity: proof } as never });
  return encoded;
}

describe('the project as the editor reads it', () => {
  it('leaves out the stored source proof, so Save As of a vanished project can encode it again', () => {
    const stored = storedWithSourceProof();
    // The defect of 3.7.0: the raw decode kept the proof and encoding it again threw.
    expect(() => captureEditorProjectDomains(decodeProjectDomains(stored.entities, stored.workspace))).toThrow(/Unclassified persisted field/);

    const editorProject = decodeEditorProject(stored.entities, stored.workspace);
    expect(JSON.stringify(editorProject)).not.toContain('$sourceIdentity');
    expect(editorProject.media.map(item => item.id)).toEqual(['source']);
    const again = captureEditorProjectDomains({ ...editorProject, name: 'Rescued' });
    expect(again.entities.get(entityKey('media', 'project', 'source'))).toBeTruthy();
  });
});
