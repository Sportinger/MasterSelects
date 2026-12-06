import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMIDIControllerCalibration } from '../../src/components/panels/midiController/useMIDIControllerCalibration';
import { MIDIMIX_PROFILE } from '../../src/services/midi/controller/midiControllerProfiles';
import { parseMIDIInputMonitorEvent } from '../../src/services/midi/midiInputMonitor';
import { useMIDIControllerStore } from '../../src/stores/midiControllerStore';

const SEND_ALL_CCS = [16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62];

describe('Re-learn controller map (calibration)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useMIDIControllerStore.setState({ calibrations: {}, calibration: null });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    useMIDIControllerStore.setState({ calibrations: {}, calibration: null });
  });

  const setup = () => {
    const hook = renderHook(() => useMIDIControllerCalibration(MIDIMIX_PROFILE));
    act(() => hook.result.current.start());
    const send = (data: number[]) => {
      const event = parseMIDIInputMonitorEvent(data, 'mix', Date.now());
      if (!event) throw new Error('not a MIDI event');
      act(() => {
        hook.result.current.capture(event);
      });
    };
    const wait = (ms: number) => act(() => {
      vi.advanceTimersByTime(ms);
    });
    return { hook, send, wait };
  };

  it('a SEND ALL burst changes nothing', () => {
    const { send, wait } = setup();
    for (const cc of SEND_ALL_CCS) {
      send([0xb0, cc, 64]);
      wait(1);
    }
    wait(1000);
    const state = useMIDIControllerStore.getState();
    expect(state.calibrations['akai-midimix'] ?? {}).toEqual({});
    expect(state.calibration).toMatchObject({ index: 0 });
    expect(state.calibration?.conflict).toBeUndefined();
  });

  it('takes one deliberate touch per step, also a turning knob', () => {
    const { hook, send, wait } = setup();
    expect(hook.result.current.current?.id).toBe('knob-1-1');
    // The unit sends something custom for the first knob; the knob keeps sending while it turns.
    for (let value = 10; value < 40; value += 3) {
      send([0xb0, 102, value]);
      wait(20);
    }
    wait(300);
    expect(useMIDIControllerStore.getState().calibrations['akai-midimix']).toEqual({
      'knob-1-1': { type: 'control-change', channel: 1, control: 102 },
    });
    expect(hook.result.current.current?.id).toBe('knob-2-1');
    // The same knob keeps turning: no further step is taken.
    send([0xb0, 102, 50]);
    wait(300);
    expect(hook.result.current.current?.id).toBe('knob-2-1');
  });

  it('a touch on the right control of a factory unit keeps the factory map', () => {
    const { hook, send, wait } = setup();
    send([0xb0, 16, 70]);
    wait(300);
    expect(useMIDIControllerStore.getState().calibrations['akai-midimix'] ?? {}).toEqual({});
    expect(hook.result.current.current?.id).toBe('knob-2-1');
  });

  it('asks before taking a message that another control already sends', () => {
    const { hook, send, wait } = setup();
    send([0xb0, 19, 70]); // the first fader, not the first knob
    wait(300);
    expect(hook.result.current.conflict?.owner.id).toBe('fader-1');
    expect(hook.result.current.current?.id).toBe('knob-1-1');
    expect(useMIDIControllerStore.getState().calibrations['akai-midimix'] ?? {}).toEqual({});

    act(() => hook.result.current.dismissConflict());
    expect(hook.result.current.conflict).toBeNull();
    expect(hook.result.current.current?.id).toBe('knob-1-1');

    wait(800);
    send([0xb0, 19, 71]);
    wait(300);
    act(() => hook.result.current.confirmConflict());
    expect(useMIDIControllerStore.getState().calibrations['akai-midimix']?.['knob-1-1'])
      .toEqual({ type: 'control-change', channel: 1, control: 19 });
    expect(hook.result.current.current?.id).toBe('knob-2-1');
  });
});
