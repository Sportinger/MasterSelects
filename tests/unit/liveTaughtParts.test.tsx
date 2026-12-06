import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveTaughtParts } from '../../src/components/panels/livePitch/LiveTaughtParts';
import { LiveNotesMidiDevice } from '../../src/services/livePitch/liveNotesMidiDevice';
import { DEFAULT_LIVE_PITCH_OUTPUTS } from '../../src/services/livePitch/livePitchTypes';
import { LiveParts } from '../../src/services/livePitch/parts/liveParts';
import { decodePartNotes, encodePartNotes, type PartFrame } from '../../src/services/livePitch/parts/partNotes';
import { didSavingLivePitchSettingsFail, IDLE_LIVE_PITCH_STATUS, useLivePitchStore } from '../../src/stores/livePitchStore';

const KEY = 'masterselects-live-notes';
const draft = { seconds: 10, notes: encodePartNotes([{ start: 0, length: 20, note: 60, velocity: 90 }]) };
const store = () => useLivePitchStore.getState();
const partNames = () => store().analyses[0].taughtParts.map(({ name, slot }) => `${slot} ${name}`);

/** One note every `step` frames. */
function play(notes: number[], step = 15): PartFrame[] {
  return notes.flatMap((note) => Array.from({ length: step }, (_, i): PartFrame => ({
    events: i === 0 ? [{ type: 'on', note, velocity: 80 }] : i === step - 1 ? [{ type: 'off', note, velocity: 0 }] : [],
    notes: [],
  })));
}
const TUNE = [60, 64, 67, 65, 62, 69, 67, 64, 60, 59, 62, 65, 64, 60, 67, 72];
const OTHER = [72, 71, 69, 72, 67, 64, 65, 60, 62, 64, 60, 69, 71, 59, 60, 62];

beforeEach(() => {
  localStorage.clear();
  useLivePitchStore.setState({ analyses: [], runtime: {} });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('notes of a part', () => {
  it('survive saving in about five bytes each; unknown formats are refused, not guessed', () => {
    const notes = Array.from({ length: 200 }, (_, i) => ({ start: i * 13, length: 5 + i * 3, note: 21 + (i % 88), velocity: 1 + (i % 127) }));
    const text = encodePartNotes(notes);
    expect(decodePartNotes(text)).toEqual(notes);
    expect(text.length).toBeLessThan(200 * 8);
    expect(decodePartNotes('2:abcd')).toBeNull();
    expect(decodePartNotes('1:%%%')).toBeNull();
  });
});

describe('saved parts', () => {
  it('keep their slot and the other parts through add, rename, delete and other edits', () => {
    const { id } = store().addAnalysis('input');
    for (let i = 0; i < 3; i += 1) store().addTaughtPart(id, draft);
    const [first, second] = store().analyses[0].taughtParts;
    store().renameTaughtPart(id, second.id, 'Storm');
    store().removeTaughtPart(id, first.id);
    store().updateAnalysis(id, { sensitivity: 1 });
    expect(partNames()).toEqual(['1 Storm', '2 Part C']);
    expect(store().addTaughtPart(id, draft)?.slot).toBe(0);
    for (let i = 0; i < 5; i += 1) expect(store().addTaughtPart(id, draft)).not.toBeNull();
    expect(store().addTaughtPart(id, draft)).toBeNull();
    expect(store().analyses[0].taughtParts).toHaveLength(8);
  });

  it('analyses saved before parts existed load with none', async () => {
    localStorage.setItem(KEY, JSON.stringify({ state: { analyses: [{ id: 'a', label: 'Live Notes 1', outputs: { notes: true } }] }, version: 0 }));
    await useLivePitchStore.persist.rehydrate();
    expect(store().analyses[0]).toMatchObject({ taughtParts: [], outputs: { taught: true } });
  });

  it('a running status neither writes nor overwrites what another tab saved; its change is taken over', async () => {
    const { id } = store().addAnalysis('input');
    store().addTaughtPart(id, draft);
    const saved = JSON.parse(localStorage.getItem(KEY)!) as { state: { analyses: Array<{ taughtParts: unknown[] }> } };
    saved.state.analyses[0].taughtParts.push({ ...draft, id: 'p', name: 'From the other tab', slot: 1 });
    localStorage.setItem(KEY, JSON.stringify(saved));
    store().setRuntime(id, { levelDb: -20 });
    expect(localStorage.getItem(KEY)).toBe(JSON.stringify(saved));
    window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: JSON.stringify(saved) }));
    await vi.waitFor(() => expect(partNames()).toEqual(['0 Part A', '1 From the other tab']));
  });

  it('a full browser storage is reported and the part stays usable', () => {
    const { id } = store().addAnalysis('input');
    vi.spyOn(Object.getPrototypeOf(localStorage) as Storage, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
    expect(store().addTaughtPart(id, draft)).not.toBeNull();
    expect(didSavingLivePitchSettingsFail()).toBe(true);
    expect(store().analyses[0].taughtParts).toHaveLength(1);
  });
});

describe('teaching and recognising', () => {
  function teach(parts: LiveParts, tune: number[]) {
    parts.startTeaching();
    play(tune).forEach((frame) => parts.push(frame));
    return parts.finishTeaching();
  }
  function taught(tunes: number[][]): LiveParts {
    const parts = new LiveParts();
    parts.setParts(tunes.map((tune, slot) => {
      const result = teach(new LiveParts(), tune);
      if (!result || 'problem' in result) throw new Error('not taught');
      return { id: String(slot), name: `Part ${slot}`, slot, ...result.draft };
    }));
    return parts;
  }
  const last = (parts: LiveParts, frames: PartFrame[]) => {
    frames.forEach((frame) => parts.push(frame));
    return parts.states().find((state) => state.playing) ?? null;
  };

  it('refuses a part that is too short and names one that is much alike', () => {
    expect(teach(new LiveParts(), TUNE.slice(0, 4))).toMatchObject({ problem: expect.stringContaining('too short') });
    const parts = taught([TUNE]);
    expect(teach(parts, TUNE)).toMatchObject({ similar: 'Part 0' });
    expect(teach(parts, OTHER)).toMatchObject({ similar: null });
  });

  it('finds the part from the middle with its position, lets go when other music follows, and after silence', () => {
    const parts = taught([TUNE, OTHER]);
    const state = last(parts, play(TUNE.slice(2, 13), 13));
    expect(state?.id).toBe('0');
    expect(state!.position).toBeGreaterThan(0.7);
    expect(state!.position).toBeLessThan(0.9);
    expect(last(parts, play([61, 66, 63, 70, 68, 66, 61, 73, 70, 63, 66, 68, 61]))).toBeNull();
    expect(last(parts, play(OTHER))?.id).toBe('1');
    expect(last(parts, Array.from({ length: 160 }, () => ({ events: [], notes: [] })))).toBeNull();
  });

  it('stays on when the part starts over', () => {
    const parts = taught([TUNE, OTHER]);
    expect(last(parts, play(TUNE))?.id).toBe('0');
    const again = [...play(TUNE.slice(0, 8))].map((frame) => {
      parts.push(frame);
      return parts.states()[0].playing;
    });
    expect(again.every(Boolean)).toBe(true);
    expect(parts.states()[0].position).toBeLessThan(0.6);
  });
});

describe('MIDI values of parts', () => {
  it('sends 127 and the position while a part plays, 0 for both when it ends, is deleted or switched off', () => {
    let sent: number[][] = [];
    const device = new LiveNotesMidiDevice({ channel: 16, outputs: { ...DEFAULT_LIVE_PITCH_OUTPUTS }, send: (data) => sent.push(data) });
    const ends = [[0xbf, 42, 0], [0xbf, 50, 0]];
    device.handleTaught([{ slot: 0, playing: false, position: 0 }, { slot: 2, playing: true, position: 0.5 }]);
    expect(sent).toEqual([[0xbf, 42, 127], [0xbf, 50, 64]]);
    for (const end of [
      () => device.handleTaught([{ slot: 2, playing: false, position: 0 }]),
      () => device.handleTaught([]),
      () => device.releaseAll(),
      () => device.setOutputs({ ...DEFAULT_LIVE_PITCH_OUTPUTS, taught: false }),
    ]) {
      device.handleTaught([{ slot: 2, playing: true, position: 0.5 }]);
      sent = [];
      end();
      expect(sent).toEqual(ends);
    }
  });
});

describe('parts in the card', () => {
  it('renames on blur, keeps the name when it is emptied, and deletes one part after a second click', () => {
    const { id } = store().addAnalysis('input');
    store().addTaughtPart(id, draft);
    store().addTaughtPart(id, draft);
    const view = () => <LiveTaughtParts analysis={store().analyses[0]} status={{ ...IDLE_LIVE_PITCH_STATUS, state: 'running' }} />;
    const { rerender } = render(view());
    const name = screen.getByLabelText('Name of Part A');
    fireEvent.change(name, { target: { value: 'Storm' } });
    fireEvent.blur(name);
    rerender(view());
    fireEvent.change(screen.getByLabelText('Name of Storm'), { target: { value: ' ' } });
    fireEvent.blur(screen.getByLabelText('Name of Storm'));
    expect(partNames()).toEqual(['0 Storm', '1 Part B']);
    fireEvent.click(screen.getByLabelText('Delete Part B'));
    expect(partNames()).toHaveLength(2);
    fireEvent.click(screen.getByLabelText('Really delete Part B'));
    expect(partNames()).toEqual(['0 Storm']);
  });
});
