import { describe, expect, it, vi } from 'vitest';

// An image or model sequence whose placeholder is removed while it imports (Undo, delete, another project) stops
// with an AbortError on purpose. It reached the error ledger as "Sequence import failed: …: Sequence import target
// changed": a cancellation reported as a failure. A single import already logs it as stopped.
vi.unmock('../../src/stores/mediaStore');
vi.unmock('../../src/services/fileSystemService');
vi.mock('../../src/stores/mediaStore/init', () => ({
  triggerTimelineSave: vi.fn(),
  establishTimelineCompositionSaveBaseline: vi.fn(),
}));
vi.mock('../../src/stores/mediaStore/helpers/modelSequenceImport', () => ({
  processModelSequenceImport: vi.fn(async ({ id }: { id: string }) => {
    // The user removes the importing sequence meanwhile.
    useMediaStore.setState(state => ({ files: state.files.filter(file => file.id !== id) }));
    return { id, name: 'frame', type: 'model', parentId: null, createdAt: 1, url: '' };
  }),
}));

import { Logger } from '../../src/services/logger';
import { useMediaStore } from '../../src/stores/mediaStore';

describe('a sequence import whose media were removed meanwhile', () => {
  it('is not reported as a failure: it stopped on purpose', async () => {
    const frames = [1, 2, 3].map(index => new File(['o'], `frame_000${index}.glb`, { type: 'model/gltf-binary' }));
    await useMediaStore.getState().importFiles(frames);
    const errors = Logger.getBuffer('ERROR').filter(entry => entry.message.includes('Sequence import'));
    expect(errors).toEqual([]);
    expect(useMediaStore.getState().files).toEqual([]);
  });
});
