import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MIDIControllerLiveSource } from '../../src/components/panels/midiController/useMIDIControllerLive';
import { MIDIMIX_PROFILE } from '../../src/services/midi/controller/midiControllerProfiles';
import { clearMIDIInputMonitor, recordMIDIInputMessage } from '../../src/services/midi/midiInputMonitor';

const control = (id: string) => MIDIMIX_PROFILE.controls.find((candidate) => candidate.id === id)!;

describe('MIDI controller live source', () => {
  let frames: FrameRequestCallback[];

  beforeEach(() => {
    clearMIDIInputMonitor();
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
    vi.stubGlobal('cancelAnimationFrame', () => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const runFrame = () => frames.splice(0).forEach((callback) => callback(0));

  it('wakes only the controls whose messages arrived, once per frame', () => {
    const source = new MIDIControllerLiveSource();
    source.setDeviceIds(new Set(['mix']));
    source.start();
    const knob = vi.fn();
    const fader = vi.fn();
    const mute = vi.fn();
    source.subscribe(['cc:1:16'], knob);
    source.subscribe(['cc:1:19'], fader);
    source.subscribe(['note:1:1', 'note:1:2'], mute);

    expect(source.getLive(control('knob-1-1')).value).toBeNull();
    for (let value = 0; value < 20; value += 1) recordMIDIInputMessage([0xb0, 16, value], 'mix');
    recordMIDIInputMessage([0x90, 2, 127], 'mix');
    recordMIDIInputMessage([0xb0, 19, 64], 'other-device');
    expect(knob).not.toHaveBeenCalled();
    expect(frames).toHaveLength(1);
    runFrame();
    expect(knob).toHaveBeenCalledTimes(1);
    expect(mute).toHaveBeenCalledTimes(1);
    expect(fader).not.toHaveBeenCalled();

    const live = source.getLive(control('knob-1-1'));
    expect(live).toEqual({ value: 19, pressed: false, flashKey: 20 });
    // Same values: the same snapshot object, so React skips the re-render.
    expect(source.getLive(control('knob-1-1'))).toBe(live);
    // The Solo layer note lights the MUTE button too; the fader ignores the other device.
    expect(source.getLive(control('mute-1')).pressed).toBe(true);
    expect(source.getLive(control('fader-1')).value).toBeNull();
    source.stop();
  });

  it('counts knob and fader positions that are still unknown', () => {
    const source = new MIDIControllerLiveSource();
    source.setDeviceIds(new Set(['mix']));
    source.start();
    const keys = ['cc:1:16', 'cc:1:19', 'cc:1:62'];
    expect(keys.filter((key) => source.getValue(key) === null)).toHaveLength(3);
    // SEND ALL sends every knob and fader value at once.
    for (const cc of [16, 19, 62]) recordMIDIInputMessage([0xb0, cc, 100], 'mix');
    expect(keys.filter((key) => source.getValue(key) === null)).toHaveLength(0);
    source.stop();
  });
});
