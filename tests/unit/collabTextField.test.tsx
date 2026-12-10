// @vitest-environment jsdom
/**
 * Typing together in the text field itself: the field's draft hook (useSharedTextDraft) on real shared projects
 * (SharedEditor), two people in the same text clip.
 */
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { readAggregate } from '../../src/collab/operations/aggregate';
import { rebaseText } from '../../src/collab/text/textDiff';
import { remoteCaretsIn } from '../../src/components/collab/sharedText/useRemoteTextCarets';
import { mapSelection, useSharedTextDraft } from '../../src/components/collab/sharedText/useSharedTextDraft';
import { connectSharedText, loadSharedText, ownTextCaret, undoSharedText, type TextPlace } from '../../src/services/collab/text/collabText';
import type { PresencePerson, PresenceState } from '../../src/stores/presenceStore';
import type { CollabCluster } from '../helpers/collab/collabCluster';
import { SharedEditor } from '../helpers/collab/sharedEditor';
import { SimulatedNetwork, seededRandom } from '../helpers/collab/simulatedNetwork';
import { TEXT_CLIP, TEXT_PATH, textCluster, textProject } from '../helpers/collab/textFixture';
import { Draft } from '../helpers/collab/timelineFixture';

type Fields = Record<string, unknown>;
beforeAll(async () => {
  await loadSharedText();
});
afterEach(() => {
  cleanup();
  connectSharedText(() => null);
});
const PLACE: TextPlace = { entity: TEXT_CLIP, path: TEXT_PATH };
const steady = () => new SimulatedNetwork(seededRandom(1), { minDelay: 10, maxDelay: 10, reorder: false, duplicate: 0 });
const props = (editor: SharedEditor): Fields => (readAggregate(editor.entities, TEXT_CLIP)!.value as Fields).textProperties as Fields;
const textOf = (editor: SharedEditor): string => props(editor).text as string;
/** What the text tab commits: the field's whole new text. */
function type(editor: SharedEditor, text: string): void {
  const draft = new Draft(editor.entities);
  editor.edit('Text', draft.patch('t', { textProperties: { ...props(editor), text } }).changes);
}
async function pair(text: string): Promise<{ network: SimulatedNetwork; cluster: CollabCluster; anna: SharedEditor; ben: SharedEditor }> {
  const network = steady(),
    cluster = textCluster(network, text);
  const anna = await SharedEditor.open(cluster, 'anna', textProject(text)),
    ben = await SharedEditor.open(cluster, 'ben', textProject(text));
  network.settle();
  // Anna's tab is the editor on screen.
  connectSharedText(() => anna.shared);
  return { network, cluster, anna, ben };
}
/** The text tab's field, as Anna's editor shows it. */
function Field({ editor, shared = true }: { editor: SharedEditor; shared?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const { text, onChange } = useSharedTextDraft({
    owner: 't',
    value: textOf(editor),
    read: () => textOf(editor),
    commit: (_owner, text) => type(editor, text),
    place: shared ? PLACE : null,
    textareaRef: ref,
  });
  return <textarea aria-label="Text content" ref={ref} value={text} onChange={onChange} />;
}
function open(editor: SharedEditor) {
  const view = render(<Field editor={editor} />),
    field = view.getByLabelText('Text content') as HTMLTextAreaElement;
  act(() => field.focus());
  /** The store told the field about a change (another person's typing arrived). */
  const refresh = () => view.rerender(<Field editor={editor} />);
  const select = (start: number, end = start) => {
    field.setSelectionRange(start, end);
    act(() => {
      document.dispatchEvent(new Event('selectionchange'));
    });
  };
  /** A keystroke: the field's text becomes `text` with the caret at `caret`. */
  const input = (text: string, caret = text.length) => {
    fireEvent.change(field, { target: { value: text } });
    field.setSelectionRange(caret, caret);
  };
  return { field, refresh, select, input };
}

describe('the merge of a draft', () => {
  it('lays own unsent input onto the others’ typing and moves a selection with the text', () => {
    expect(rebaseText('Hallo Welt', 'Hallo schöne Welt', 'Oh, Hallo Welt!')).toBe('Oh, Hallo schöne Welt!');
    expect(rebaseText('abc', 'abc', 'xabc')).toBe('xabc');
    expect(rebaseText('abc', 'ab', 'abc')).toBe('ab');
    expect(mapSelection('Hallo Welt', 'Oh, Hallo Welt', 6, 10)).toEqual({ start: 10, end: 14 });
  });
});

describe('typing together in a text field', () => {
  it('sends every keystroke as typing, and both people end with both inputs', async () => {
    const { network, anna, ben } = await pair('Hallo Welt'),
      { field, refresh, input } = open(anna);
    input('Hallo, Welt', 6);
    type(ben, 'Hallo Welt!');
    network.settle();
    refresh();
    expect(field.value).toBe('Hallo, Welt!');
    expect(textOf(ben)).toBe('Hallo, Welt!');
    expect(props(anna).textCrdt).toEqual(props(ben).textCrdt);
  });

  it('never drops the others’ typing that arrived before the field heard of it', async () => {
    const { network, anna, ben } = await pair('ab'),
      { field, refresh, input } = open(anna);
    type(ben, 'abY');
    network.settle();
    // Anna's field still shows "ab" when she types: her input is laid onto the stored "abY".
    input('Xab', 1);
    refresh();
    expect(field.value).toBe('XabY');
    network.settle();
    expect(textOf(ben)).toBe('XabY');
  });

  it('keeps the own caret and selection on their characters while another person types before them', async () => {
    const { network, anna, ben } = await pair('Hallo Welt'),
      { field, refresh, select } = open(anna);
    select(6, 10);
    expect(ownTextCaret().text?.entity).toBe(TEXT_CLIP);
    type(ben, 'Oh, Hallo Welt');
    network.settle();
    refresh();
    expect(field.value).toBe('Oh, Hallo Welt');
    expect([field.selectionStart, field.selectionEnd]).toEqual([10, 14]);
  });

  it('shows the other person’s caret where it is in the text shown here, also after own typing before it', async () => {
    const { network, anna, ben } = await pair('Hallo Welt'),
      { input } = open(anna);
    const cursor = ben.shared.textSessions!.cursor(TEXT_CLIP, TEXT_PATH, 6, 10)!;
    const person = { id: 'ben', memberId: 'ben', name: 'Ben', color: '#56ccf2', state: { text: cursor } as unknown as PresenceState } as PresencePerson;
    expect(remoteCaretsIn([person], PLACE, textOf(anna))).toEqual([{ id: 'ben', name: 'Ben', color: '#56ccf2', anchor: 6, head: 10 }]);
    input('Oh, Hallo Welt', 4);
    network.settle();
    expect(remoteCaretsIn([person], PLACE, textOf(anna))).toMatchObject([{ anchor: 10, head: 14 }]);
    // An assistant has no caret; another field's caret is not drawn here.
    expect(remoteCaretsIn([{ ...person, agent: true }], PLACE, textOf(anna))).toEqual([]);
    expect(remoteCaretsIn([person], { ...PLACE, entity: 'clip/x/y' }, textOf(anna))).toEqual([]);
  });

  it('takes back only own typing with Ctrl+Z in the field, and brings it back with Ctrl+Shift+Z', async () => {
    const { network, anna, ben } = await pair('ab'),
      { field, refresh, input } = open(anna);
    input('aXb', 2);
    network.settle();
    type(ben, 'aXbY');
    network.settle();
    refresh();
    const undo = fireEvent.keyDown(field, { key: 'z', ctrlKey: true });
    expect(undo).toBe(false);
    network.settle();
    refresh();
    expect(field.value).toBe('abY');
    expect(textOf(ben)).toBe('abY');
    fireEvent.keyDown(field, { key: 'z', ctrlKey: true, shiftKey: true });
    network.settle();
    refresh();
    expect(textOf(ben)).toBe('aXbY');
    // The project's Undo does not take the same typing back a second time: the redo took its place.
    await anna.shared.navigate('undo');
    network.settle();
    expect(textOf(ben)).toBe('abY');
    expect(await anna.shared.navigate('undo')).toBeNull();
  });

  it('keeps own typing and its undo when the room answers while an edit with typing and another value is sent', async () => {
    // In the browser the text tab commits the text together with another value of the clip; sending one of the two
    // can hand in the room's answer to earlier typing before the other is sent.
    const { network, anna, ben } = await pair('ab');
    type(anna, 'aXb');
    const client = anna.shared.client as { submit: typeof anna.shared.client.submit },
      submit = client.submit.bind(client);
    let answered = false;
    client.submit = (...args) => {
      const outcome = submit(...args);
      if (!answered) {
        answered = true;
        network.settle();
      }
      return outcome;
    };
    anna.edit('Text', new Draft(anna.entities).patch('t', { textProperties: { ...props(anna), text: 'aXYb', fontSize: 99 } }).changes);
    client.submit = submit;
    expect(answered).toBe(true);
    network.settle();
    expect([textOf(anna), textOf(ben)]).toEqual(['aXYb', 'aXYb']);
    // One run of typing: Ctrl+Z takes back both inputs, and the other value stays.
    expect(undoSharedText(TEXT_CLIP, TEXT_PATH)).toBe(true);
    network.settle();
    expect([textOf(anna), textOf(ben)]).toEqual(['ab', 'ab']);
    expect(props(ben).fontSize).toBe(99);
  });

  it('holds others’ typing during an IME composition and merges both when it ends', async () => {
    const { network, anna, ben } = await pair('ka'),
      { field, refresh } = open(anna);
    fireEvent.compositionStart(field);
    fireEvent.change(field, { target: { value: 'kaん' }, nativeEvent: { isComposing: true } });
    type(ben, 'Oka');
    network.settle();
    refresh();
    // The composition is not touched while it runs.
    expect(field.value).toBe('kaん');
    expect(textOf(anna)).toBe('Oka');
    await act(async () => {
      fireEvent.compositionEnd(field);
      await Promise.resolve();
    });
    network.settle();
    refresh();
    expect(field.value).toBe('Okaん');
    expect(textOf(ben)).toBe('Okaん');
  });

  it('pastes long text, emoji and line breaks as typing', async () => {
    const { network, anna, ben } = await pair('Titel'),
      { field, refresh, input } = open(anna);
    const long = 'Zeile mit 👩‍👩‍👧 und 🎬\n'.repeat(200);
    input(`Titel\n${long}`);
    type(ben, 'Ein Titel');
    network.settle();
    refresh();
    expect(field.value).toBe(`Ein Titel\n${long}`);
    expect(textOf(ben)).toBe(`Ein Titel\n${long}`);
  });

  it('lets a third person join in the middle of the typing and end with the same text', async () => {
    const { network, cluster, anna, ben } = await pair('Hallo'),
      { input } = open(anna);
    input('Hallo Anna');
    type(ben, 'Hallo Ben');
    // Cleo opens the project while the typing is still under way.
    const cleo = await SharedEditor.open(cluster, 'cleo', textProject('Hallo'));
    input('Hallo Anna!');
    network.settle();
    expect(textOf(cleo)).toBe(textOf(anna));
    expect(textOf(ben)).toBe(textOf(anna));
    expect(textOf(anna)).toContain('Anna!');
    expect(textOf(anna)).toContain('Ben');
  });
});
