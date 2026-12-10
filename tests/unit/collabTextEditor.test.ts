// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { readAggregate } from '../../src/collab/operations/aggregate';
import { CollabCluster } from '../helpers/collab/collabCluster';
import { SharedEditor } from '../helpers/collab/sharedEditor';
import { SimulatedNetwork, seededRandom } from '../helpers/collab/simulatedNetwork';
import { TEXT_CLIP, textCluster, textProject } from '../helpers/collab/textFixture';
import { Draft, clipValue, timelineProject } from '../helpers/collab/timelineFixture';
import { encodeAggregate } from '../../src/services/project/repository/domains/jsonBoundary';
import { COLLAB_TEXT_RULES_VERSION } from '../../src/collab/protocol';
import { loadSharedText } from '../../src/services/collab/text/collabText';

type Fields = Record<string, unknown>;
beforeAll(async () => { await loadSharedText(); });
const steady = () => new SimulatedNetwork(seededRandom(1), { minDelay: 10, maxDelay: 10, reorder: false, duplicate: 0 });
const props = (editor: SharedEditor): Fields => (readAggregate(editor.entities, TEXT_CLIP)!.value as Fields).textProperties as Fields;
/** The text tab commits the field's new content; `extra` changes other text properties in the same edit. */
function type(editor: SharedEditor, text: string, extra: Fields = {}): void {
  const draft = new Draft(editor.entities);
  editor.edit('Text', draft.patch('t', { textProperties: { ...props(editor), text, ...extra } }).changes);
}
async function pair(cluster: CollabCluster, network: SimulatedNetwork, text: string) {
  const anna = await SharedEditor.open(cluster, 'anna', textProject(text)), ben = await SharedEditor.open(cluster, 'ben', textProject(text));
  network.settle();
  return { anna, ben };
}

describe('typing together in the editor', () => {
  it('merges the text of a text clip that two people edit at the same time', async () => {
    const network = steady(), cluster = textCluster(network, 'Hallo Welt'), { anna, ben } = await pair(cluster, network, 'Hallo Welt');
    type(anna, 'Hallo, Welt'); type(ben, 'Hallo Welt!');
    network.settle();
    expect(props(anna).text).toBe('Hallo, Welt!'); expect(props(ben).text).toBe('Hallo, Welt!');
    expect(props(anna).textCrdt).toEqual(props(ben).textCrdt);
    expect([...anna.notices, ...ben.notices]).toEqual([]);
  });

  it('takes back own typing with Undo in the order of the own edits, other edits through the UndoStack', async () => {
    const network = steady(), cluster = textCluster(network, 'ab'), { anna, ben } = await pair(cluster, network, 'ab');
    type(anna, 'aXb'); network.settle();
    type(anna, 'aXb', { fontSize: 60 }); network.settle();
    type(ben, 'aXbY'); network.settle();
    type(anna, 'aXZbY'); network.settle();
    await anna.shared.navigate('undo'); network.settle();
    expect(props(ben)).toMatchObject({ text: 'aXbY', fontSize: 60 });
    await anna.shared.navigate('undo'); network.settle();
    expect(props(ben)).toMatchObject({ text: 'aXbY', fontSize: 40 });
    await anna.shared.navigate('undo'); network.settle();
    expect(props(ben)).toMatchObject({ text: 'abY', fontSize: 40 });
    await anna.shared.navigate('redo'); network.settle();
    expect(props(ben).text).toBe('aXbY');
  });

  it('splits an edit of text and style into typing and an ordinary edit', async () => {
    const network = steady(), cluster = textCluster(network, 'Titel'), { anna, ben } = await pair(cluster, network, 'Titel');
    type(anna, 'Titel 2', { color: 'red' }); type(ben, 'Ein Titel');
    network.settle();
    expect(props(anna)).toMatchObject({ text: 'Ein Titel 2', color: 'red' });
    await anna.shared.navigate('undo'); network.settle();
    expect(props(ben)).toMatchObject({ text: 'Ein Titel', color: 'red' });
    await anna.shared.navigate('undo'); network.settle();
    expect(props(ben).color).toBeUndefined();
  });

  it('merges the text of a 3D text clip the same way', async () => {
    const network = steady(),
      project = () => {
        const entities = timelineProject([['t', 'v1', 0, 10]]);
        for (const [id, entity] of encodeAggregate(TEXT_CLIP, 'clip-aggregate', clipValue('t', 'v1', 0, 10, { text3DProperties: { text: 'Kiwi', size: 1 } })))
          entities.set(id, entity);
        return entities;
      };
    const cluster = new CollabCluster(network, project(), undefined, COLLAB_TEXT_RULES_VERSION);
    const anna = await SharedEditor.open(cluster, 'anna', project()), ben = await SharedEditor.open(cluster, 'ben', project());
    network.settle();
    const three = (editor: SharedEditor): Fields => (readAggregate(editor.entities, TEXT_CLIP)!.value as Fields).text3DProperties as Fields;
    const type3d = (editor: SharedEditor, text: string) =>
      editor.edit('Text', new Draft(editor.entities).patch('t', { text3DProperties: { ...three(editor), text } }).changes);
    type3d(anna, 'Kiwi!'); type3d(ben, 'Eine Kiwi');
    network.settle();
    expect(three(anna).text).toBe('Eine Kiwi!'); expect(three(ben).text).toBe('Eine Kiwi!');
    expect(three(anna).textCrdt).toEqual(three(ben).textCrdt);
    expect([...anna.notices, ...ben.notices]).toEqual([]);
  });

  it('keeps the later value in rooms without the text rules', async () => {
    const network = steady(), cluster = new CollabCluster(network, textProject('Hallo')), { anna, ben } = await pair(cluster, network, 'Hallo');
    type(anna, 'Hallo Anna'); type(ben, 'Hallo Ben');
    network.settle();
    expect(props(anna).text).toBe('Hallo Ben'); expect(props(anna).textCrdt).toBeUndefined();
    expect(anna.notices.map(notice => notice.kind)).toEqual(['overwritten']);
  });
});
