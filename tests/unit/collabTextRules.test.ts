// @vitest-environment node
/** A room shared before typing together (rules 1) moves to the text rules without losing anything. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { COLLAB_RULES_VERSION, COLLAB_TEXT_RULES_VERSION } from '../../src/collab/protocol';
import { readAggregate } from '../../src/collab/operations/aggregate';
import { MemorySequencerStore } from '../../src/collab/sequencer/MemorySequencerStore';
import { loadSharedText } from '../../src/services/collab/text/collabText';
import { followRoomRules, mayMoveRoomsHere, newerRules, onPartsChange, shouldRaiseRules } from '../../src/services/collab/text/textRules';
import { hasCollabFeature, useCollabStore } from '../../src/stores/collabStore';
import { CollabCluster } from '../helpers/collab/collabCluster';
import { SimulatedNetwork, seededRandom } from '../helpers/collab/simulatedNetwork';
import { TEXT_CLIP, Typist, textProject } from '../helpers/collab/textFixture';
import { Draft } from '../helpers/collab/timelineFixture';

type Fields = Record<string, unknown>;
beforeAll(async () => {
  await loadSharedText();
});
const steady = () => new SimulatedNetwork(seededRandom(3), { minDelay: 10, maxDelay: 10, reorder: false, duplicate: 0 });
const PRODUCTION = 'https://www.masterselects.com', PREVIEW = 'https://cloud-preview.masterselects.pages.dev';
const at = (textOn: boolean, origin = PRODUCTION, sharedOn?: string) => ({ textOn, origin, sharedOn });
const member = (role: 'view' | 'comment' | 'edit' | 'manage') => ({ memberId: 'm', name: 'M', kind: 'person' as const, role });

describe('when a room asks for the text rules', () => {
  it('only an editor with the part on asks', () => {
    expect(shouldRaiseRules(COLLAB_RULES_VERSION, member('edit'), at(true))).toBe(true);
    expect(shouldRaiseRules(COLLAB_RULES_VERSION, member('manage'), at(true))).toBe(true);
    expect(shouldRaiseRules(COLLAB_RULES_VERSION, member('comment'), at(true))).toBe(false);
    expect(shouldRaiseRules(COLLAB_RULES_VERSION, member('edit'), at(false))).toBe(false);
    expect(shouldRaiseRules(COLLAB_TEXT_RULES_VERSION, member('edit'), at(true))).toBe(false);
    expect(shouldRaiseRules(COLLAB_RULES_VERSION, null, at(true))).toBe(false);
    expect(newerRules(COLLAB_RULES_VERSION)).toBe(COLLAB_TEXT_RULES_VERSION);
    expect(newerRules(COLLAB_TEXT_RULES_VERSION)).toBeNull();
  });

  it('asks again when the server turns the part on after the room is live, as after the first reload once it is on', () => {
    // The editor starts with the parts it remembered (without `text`); the server's answer comes later.
    useCollabStore.setState({ features: ['review', 'show'] });
    const asked: boolean[] = [],
      stop = onPartsChange(() => asked.push(shouldRaiseRules(COLLAB_RULES_VERSION, member('edit'), at(hasCollabFeature('text')))));
    useCollabStore.setState({ features: ['review', 'show', 'text'] });
    stop();
    useCollabStore.setState({ features: ['review'] });
    expect(asked).toEqual([true]);
  });

  it('away from production moves only rooms shared on the same site, so a production link opened there by mistake moves nothing', () => {
    const editor = member('edit');
    // A production project, joined or shared before the site was noted, or shared on production.
    expect(shouldRaiseRules(COLLAB_RULES_VERSION, editor, at(true, PREVIEW))).toBe(false);
    expect(shouldRaiseRules(COLLAB_RULES_VERSION, editor, at(true, PREVIEW, PRODUCTION))).toBe(false);
    expect(shouldRaiseRules(COLLAB_RULES_VERSION, editor, at(true, 'http://localhost:5173', PRODUCTION))).toBe(false);
    // Shared on the preview itself.
    expect(shouldRaiseRules(COLLAB_RULES_VERSION, editor, at(true, PREVIEW, PREVIEW))).toBe(true);
    // Production moves every room, also one shared elsewhere or joined.
    expect(shouldRaiseRules(COLLAB_RULES_VERSION, editor, at(true, PRODUCTION))).toBe(true);
    expect(shouldRaiseRules(COLLAB_RULES_VERSION, editor, at(true, 'https://masterselects.com', PREVIEW))).toBe(true);
    expect(mayMoveRoomsHere(undefined, PREVIEW)).toBe(false);
  });

  it('moves the room, turns every connection away, and the devices go on with the text rules without losing an edit', async () => {
    const network = steady(), store = new MemorySequencerStore(), cluster = new CollabCluster(network, textProject('Hallo'), store);
    const anna = cluster.addDevice('anna'), ben = cluster.addDevice('ben'), viewer = cluster.addDevice('vera', 'view');
    network.settle();
    // A viewer cannot move the room.
    viewer.client.raiseRules(COLLAB_TEXT_RULES_VERSION);
    network.settle();
    expect(store.room()!.rules).toBe(COLLAB_RULES_VERSION);
    expect(anna.client.raiseRules(COLLAB_TEXT_RULES_VERSION)).toBe(true);
    // Ben's edit is under way while the room moves.
    const draft = new Draft(ben.entities), props = (readAggregate(ben.entities, TEXT_CLIP)!.value as Fields).textProperties as Fields;
    ben.edit('Text', draft.patch('t', { textProperties: { ...props, text: 'Hallo Ben' } }).changes);
    network.settle();
    expect(store.room()!.rules).toBe(COLLAB_TEXT_RULES_VERSION);
    // Every connection was closed (the room tests in collabRoom.test.ts see the `rules` refusal arrive).
    for (const device of [anna, ben, viewer]) expect(device.online).toBe(false);
    // An editor that knows only rules 1 is turned away again; nothing changes.
    ben.connect();
    network.settle();
    expect(ben.online).toBe(false);
    expect(store.room()!.head).toBe(0);
    // Starting again with the text rules: Ben's waiting edit arrives, and both now merge their typing.
    for (const device of [anna, ben, viewer]) device.restartWithRules(COLLAB_TEXT_RULES_VERSION);
    cluster.settle();
    expect(anna.client.getStatus().state).toBe('live');
    const text = (device: typeof anna) => ((readAggregate(device.entities, TEXT_CLIP)!.value as Fields).textProperties as Fields).text;
    expect(text(anna)).toBe('Hallo Ben');
    const annaTypes = new Typist(anna), benTypes = new Typist(ben);
    annaTypes.insert(5, ', Anna');
    benTypes.insert(9, '!');
    cluster.settle();
    expect(text(anna)).toBe('Hallo, Anna Ben!');
    expect(text(ben)).toBe('Hallo, Anna Ben!');
    expect(text(viewer)).toBe('Hallo, Anna Ben!');
    // Rules never go back down.
    anna.client.raiseRules(COLLAB_RULES_VERSION);
    network.settle();
    expect(store.room()!.rules).toBe(COLLAB_TEXT_RULES_VERSION);
  });
});

describe('an editor turned away for its rules', () => {
  const follow = async (current: number, raisedHere: boolean, hidden = false) => {
    const saved: number[] = [], notes: string[] = [], reload = vi.fn();
    await followRoomRules({
      current,
      save: async rules => { saved.push(rules); },
      notify: message => { notes.push(message.text); },
      raisedHere,
      reload,
      hidden: () => hidden,
    });
    return { saved, notes, reloads: reload.mock.calls.length };
  };
  it('stores the newer rules and starts again at once where it asked for them, or where nobody looks', async () => {
    expect(await follow(COLLAB_RULES_VERSION, true)).toEqual({ saved: [2], notes: [], reloads: 1 });
    expect(await follow(COLLAB_RULES_VERSION, false, true)).toEqual({ saved: [2], notes: [], reloads: 1 });
  });
  it('asks a person at work to reload, and says when only an update helps', async () => {
    expect(await follow(COLLAB_RULES_VERSION, false)).toEqual({ saved: [2], notes: ['Typing together is on in this project'], reloads: 0 });
    expect(await follow(COLLAB_TEXT_RULES_VERSION, false)).toEqual({ saved: [], notes: ['This project needs a newer MasterSelects version'], reloads: 0 });
  });
});
