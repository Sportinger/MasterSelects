import { beforeEach, describe, expect, it } from 'vitest';

import { NOTEBOOK_PARAGRAPH_BREAK as BREAK } from '../../src/services/documents/notebookRange';
import { useDocumentsStore } from '../../src/stores/documentsStore';
import type { DocumentBlock, DocumentBlockKind } from '../../src/types/documents';

/**
 * X12: with scene numbers locked, a scene heading written into the text (Enter, Scene format, typing) took
 * the locked number of the scene after it, which lost its number; numbers then doubled. The new heading
 * gets a letter number (1A) and every locked scene keeps its own.
 */
const blocks: DocumentBlock[] = [
  { id: 's1', kind: 'scene', text: 'INT. KITCHEN - DAY' },
  { id: 'a1', kind: 'action', text: 'Mira pours coffee.' },
  { id: 's2', kind: 'scene', text: 'EXT. STREET - DAY' },
  { id: 'a2', kind: 'action', text: 'Rain.' },
  { id: 's3', kind: 'scene', text: 'INT. CAR - NIGHT' },
];

const store = () => useDocumentsStore.getState();
const doc = () => store().documents[0];
const scenes = () => doc().blocks.filter(block => block.kind === 'scene').map(block => [block.text, block.sceneNumber]);

describe('locked screenplay scene numbers (X12)', () => {
  beforeEach(() => {
    useDocumentsStore.setState({ documents: [], activeDocumentId: null });
    const id = store().importDocument('Script', 'screenplay', structuredClone(blocks), { kind: 'blank' } as never);
    store().lockSceneNumbers(id);
  });

  it('gives a heading typed after scene 1 the number 1A and keeps 2 and 3', () => {
    // The editor's text diff lands at the start of scene 2: "EXT. BRIDGE - NIGHT" + break in front of it.
    const kinds: DocumentBlockKind[] = ['scene', 'action', 'scene', 'scene', 'action', 'scene'];
    store().applyEditorState(doc().id, { blockId: 's2', offset: 0 }, { blockId: 's2', offset: 0 },
      `EXT. BRIDGE - NIGHT${BREAK}`, kinds, []);
    expect(scenes()).toEqual([
      ['INT. KITCHEN - DAY', '1'], ['EXT. BRIDGE - NIGHT', '1A'], ['EXT. STREET - DAY', '2'], ['INT. CAR - NIGHT', '3'],
    ]);
  });

  it('keeps the number when Enter is pressed at the start of a locked scene', () => {
    const kinds: DocumentBlockKind[] = ['scene', 'action', 'action', 'scene', 'action', 'scene'];
    store().applyEditorState(doc().id, { blockId: 's2', offset: 0 }, { blockId: 's2', offset: 0 }, BREAK, kinds, []);
    expect(scenes()).toEqual([['INT. KITCHEN - DAY', '1'], ['EXT. STREET - DAY', '2'], ['INT. CAR - NIGHT', '3']]);
    expect(doc().blocks.find(block => block.text === 'EXT. STREET - DAY')?.id).toBe('s2');
  });

  it('leaves an older numberless scene alone while typing elsewhere (review)', () => {
    const id = doc().id;
    useDocumentsStore.setState(state => ({ documents: state.documents.map(item => ({ ...item,
      blocks: item.blocks.map(block => block.id === 's3' ? { ...block, sceneNumber: undefined } : block) })) }));
    const kinds = doc().blocks.map(block => block.kind);
    store().applyEditorState(id, { blockId: 'a1', offset: 4 }, { blockId: 'a1', offset: 4 }, 'x', kinds, []);
    expect(doc().blocks.find(block => block.id === 's3')?.sceneNumber).toBeUndefined();
  });

  it('does not hand out a letter number that a scene turned into action still holds (review)', () => {
    const id = doc().id;
    store().insertBlock(id, 'a1', 'scene', 'EXT. BRIDGE - NIGHT');
    const bridge = doc().blocks.find(block => block.text === 'EXT. BRIDGE - NIGHT')!;
    expect(bridge.sceneNumber).toBe('1A');
    useDocumentsStore.setState(state => ({ documents: state.documents.map(item => ({ ...item,
      blocks: item.blocks.map(block => block.id === bridge.id ? { ...block, kind: 'action' as const } : block) })) }));
    const next = store().insertBlock(id, 'a1', 'scene', 'EXT. PIER - NIGHT');
    expect(doc().blocks.find(block => block.id === next)?.sceneNumber).toBe('1B');
  });
});
