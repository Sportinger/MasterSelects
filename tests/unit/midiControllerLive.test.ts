import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MIDI_GLOW_FADE_MS,
  MIDIControllerLiveSource,
} from '../../src/components/panels/midiController/useMIDIControllerLive';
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
    vi.restoreAllMocks();
  });

  const runFrame = (time = 0) => frames.splice(0).forEach((callback) => callback(time));

  it('glows while messages arrive and fades slowly after the last one, without restarting', () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const source = new MIDIControllerLiveSource();
    source.setDeviceIds(new Set(['mix']));
    source.start();
    const element = { style: { opacity: '' } };
    source.registerGlow(['cc:1:16'], element);
    expect(element.style.opacity).toBe('0');

    // Turning the knob for 300 ms: one message every 10 ms, one frame every 16 ms.
    const opacities: number[] = [];
    for (let t = 0; t <= 300; t += 2) {
      now = 1000 + t;
      if (t % 10 === 0) recordMIDIInputMessage([0xb0, 16, t % 128], 'mix');
      if (t % 16 === 0) {
        runFrame(now);
        opacities.push(Number(element.style.opacity));
      }
    }
    // Rises smoothly and never drops back while the knob keeps moving.
    expect(opacities[0]).toBeLessThan(0.3);
    for (let i = 1; i < opacities.length; i += 1) expect(opacities[i]).toBeGreaterThanOrEqual(opacities[i - 1]);
    expect(opacities.at(-1)).toBeGreaterThan(0.95);

    // After the last message: still bright for a moment, then off within the fade time.
    const lastMessageAt = now;
    const fade: number[] = [];
    while (frames.length > 0 && now < lastMessageAt + 2000) {
      now += 16;
      runFrame(now);
      fade.push(Number(element.style.opacity));
    }
    const offAt = now - lastMessageAt;
    expect(fade.at(-1)).toBe(0);
    expect(offAt).toBeGreaterThan(MIDI_GLOW_FADE_MS * 0.8);
    expect(offAt).toBeLessThan(MIDI_GLOW_FADE_MS + 300);
    for (let i = 1; i < fade.length; i += 1) expect(fade[i]).toBeLessThanOrEqual(fade[i - 1] + 1e-9);
    // The loop stops once everything is dark.
    expect(frames).toHaveLength(0);
    source.stop();
  });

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
    // One frame for the values, one for the activity glow.
    expect(frames).toHaveLength(2);
    runFrame();
    expect(knob).toHaveBeenCalledTimes(1);
    expect(mute).toHaveBeenCalledTimes(1);
    expect(fader).not.toHaveBeenCalled();

    const live = source.getLive(control('knob-1-1'));
    expect(live).toEqual({ value: 19, pressed: false });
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
