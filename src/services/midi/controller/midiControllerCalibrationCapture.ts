// Calibrate mode takes one deliberate touch per step. A touch is accepted only after a short quiet
// window in which no other control sent anything: SEND ALL (every knob and fader within a few
// milliseconds), or two controls moved at once, are dropped as a whole, and the stragglers of such a
// burst are ignored until the device has been quiet for a moment.

import type { MIDIInputMonitorEvent } from '../midiInputMonitor';
import { MIDI_SYNTHETIC_SOURCE_ID } from '../midiInputMonitor';

/** A touch counts once no other control has sent for this long after it. */
export const MIDI_CALIBRATION_SETTLE_MS = 150;
/** After a burst, messages are ignored until the device has been quiet this long. */
export const MIDI_CALIBRATION_BURST_QUIET_MS = 400;
/** A knob keeps sending while it turns: the control just recorded is ignored this long after its last message. */
export const MIDI_CALIBRATION_SAME_CONTROL_HOLD_MS = 700;

interface PendingTouch {
  event: MIDIInputMonitorEvent;
  keys: Set<string>;
}

export class MIDICalibrationCapture {
  private pending: PendingTouch | null = null;
  private quietUntil = Number.NEGATIVE_INFINITY;
  private lastRecorded: { key: string; at: number } | null = null;

  reset(): void {
    this.pending = null;
    this.quietUntil = Number.NEGATIVE_INFINITY;
    this.lastRecorded = null;
  }

  /**
   * Feed a message. Returns true when it starts a new candidate touch: the caller then calls
   * settle() once MIDI_CALIBRATION_SETTLE_MS have passed.
   */
  feed(event: MIDIInputMonitorEvent): boolean {
    if (event.sourceId === MIDI_SYNTHETIC_SOURCE_ID || event.kind === 'note-off') return false;
    const last = this.lastRecorded;
    if (last && last.key === event.key && event.at - last.at < MIDI_CALIBRATION_SAME_CONTROL_HOLD_MS) {
      last.at = event.at;
      return false;
    }
    if (event.at < this.quietUntil) {
      this.quietUntil = event.at + MIDI_CALIBRATION_BURST_QUIET_MS;
      return false;
    }
    if (this.pending) {
      this.pending.keys.add(event.key);
      if (this.pending.keys.size > 1) {
        // More than one control within the window: SEND ALL or an accidental double touch.
        this.pending = null;
        this.quietUntil = event.at + MIDI_CALIBRATION_BURST_QUIET_MS;
      }
      return false;
    }
    this.pending = { event, keys: new Set([event.key]) };
    return true;
  }

  /** The single deliberate touch once its window has passed, else null. */
  settle(now: number): MIDIInputMonitorEvent | null {
    const pending = this.pending;
    if (!pending || now - pending.event.at < MIDI_CALIBRATION_SETTLE_MS) return null;
    this.pending = null;
    return pending.event;
  }

  /** The touch was used for a step: its further messages (a turning knob) are ignored for a moment. */
  markRecorded(event: MIDIInputMonitorEvent, now: number = event.at): void {
    this.lastRecorded = { key: event.key, at: now };
  }
}
