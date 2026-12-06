// Live values for the controller picture. One source per panel reads the MIDI input monitor,
// filtered to the shown device, and once per animation frame wakes only the controls whose
// messages arrived: each control subscribes to its own CC or notes, so a moving knob re-renders
// its own ring and nothing else of the panel.

import { useCallback, useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import {
  getMIDIInputMonitorValue,
  MIDI_SYNTHETIC_SOURCE_ID,
  subscribeMIDIInputMonitor,
  type MIDIInputMonitorEvent,
} from '../../../services/midi/midiInputMonitor';
import { getMIDIMessageKey, type MIDIControllerControl } from '../../../services/midi/controller/midiControllerProfiles';

export interface MIDIControlLive {
  /** Last value from the device (0–127); null until the control has sent anything. */
  value: number | null;
  pressed: boolean;
  /** Counts the messages that arrived; re-keys the flash so its animation restarts. */
  flashKey: number;
}

export const NO_MIDI_CONTROL_LIVE: MIDIControlLive = { value: null, pressed: false, flashKey: 0 };

/** Messages without a source (Live Notes, tests) and the editor's own Assign messages always count. */
export function acceptsMIDISource(deviceIds: ReadonlySet<string>, sourceId: string | undefined): boolean {
  return !sourceId || sourceId === MIDI_SYNTHETIC_SOURCE_ID || deviceIds.has(sourceId);
}

/** The monitor keys a control listens to: its own message first, then its alternate layers. */
export function getMIDIControlKeys(control: MIDIControllerControl): string[] {
  return [control.message, ...(control.alternates ?? []).map((alternate) => alternate.message)]
    .flatMap((message) => (message ? [getMIDIMessageKey(message)] : []));
}

function sameDeviceIds(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const id of a) if (!b.has(id)) return false;
  return true;
}

export class MIDIControllerLiveSource {
  private deviceIds: ReadonlySet<string> = new Set();
  private readonly flashCounts = new Map<string, number>();
  private readonly listeners = new Map<string, Set<() => void>>();
  private readonly dirty = new Set<string>();
  private readonly snapshots = new Map<string, MIDIControlLive>();
  private frame: number | null = null;
  private stopMonitor: (() => void) | null = null;
  private onEvent: ((event: MIDIInputMonitorEvent) => void) | undefined;

  start(): void {
    if (!this.stopMonitor) this.stopMonitor = subscribeMIDIInputMonitor(this.handleEvent);
  }

  stop(): void {
    this.stopMonitor?.();
    this.stopMonitor = null;
    if (this.frame !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  /** Called for every accepted message, synchronously (Calibrate, generic auto-learn). */
  setOnEvent(onEvent: ((event: MIDIInputMonitorEvent) => void) | undefined): void {
    this.onEvent = onEvent;
  }

  setDeviceIds(deviceIds: ReadonlySet<string>): void {
    if (sameDeviceIds(this.deviceIds, deviceIds)) return;
    this.deviceIds = deviceIds;
    for (const key of this.listeners.keys()) this.dirty.add(key);
    this.schedule();
  }

  subscribe(keys: readonly string[], listener: () => void): () => void {
    for (const key of keys) {
      let set = this.listeners.get(key);
      if (!set) {
        set = new Set();
        this.listeners.set(key, set);
      }
      set.add(listener);
    }
    return () => {
      for (const key of keys) {
        const set = this.listeners.get(key);
        set?.delete(listener);
        if (set?.size === 0) this.listeners.delete(key);
      }
    };
  }

  /** Last value of one message from the shown device, or null. */
  getValue(key: string): number | null {
    const stored = getMIDIInputMonitorValue(key);
    return stored && acceptsMIDISource(this.deviceIds, stored.sourceId) ? stored.value : null;
  }

  /** Stable snapshot per control: the same object until one of its values changes. */
  getLive(control: MIDIControllerControl): MIDIControlLive {
    const keys = getMIDIControlKeys(control);
    let value: number | null = null;
    let pressed = false;
    let flashKey = 0;
    keys.forEach((key, index) => {
      flashKey += this.flashCounts.get(key) ?? 0;
      const stored = getMIDIInputMonitorValue(key);
      if (!stored || !acceptsMIDISource(this.deviceIds, stored.sourceId)) return;
      if (index === 0 && control.message) value = stored.value;
      pressed ||= stored.pressed;
    });
    const cacheKey = `${control.id}|${keys.join(',')}`;
    const cached = this.snapshots.get(cacheKey);
    if (cached && cached.value === value && cached.pressed === pressed && cached.flashKey === flashKey) return cached;
    const next = { value, pressed, flashKey };
    this.snapshots.set(cacheKey, next);
    return next;
  }

  private readonly handleEvent = (event: MIDIInputMonitorEvent): void => {
    if (!acceptsMIDISource(this.deviceIds, event.sourceId)) return;
    this.onEvent?.(event);
    // A Note Off only releases the button; the flash belongs to the press.
    if (event.kind !== 'note-off') this.flashCounts.set(event.key, (this.flashCounts.get(event.key) ?? 0) + 1);
    this.dirty.add(event.key);
    this.schedule();
  };

  private schedule(): void {
    if (this.frame !== null || this.dirty.size === 0) return;
    if (typeof requestAnimationFrame !== 'function') {
      this.flush();
      return;
    }
    this.frame = requestAnimationFrame(this.flush);
  }

  private readonly flush = (): void => {
    this.frame = null;
    const woken = new Set<() => void>();
    for (const key of this.dirty) {
      for (const listener of this.listeners.get(key) ?? []) woken.add(listener);
    }
    this.dirty.clear();
    woken.forEach((listener) => listener());
  };
}

/** One live source for the panel's lifetime. */
export function useMIDIControllerLiveSource(
  deviceIds: ReadonlySet<string>,
  onEvent?: (event: MIDIInputMonitorEvent) => void,
): MIDIControllerLiveSource {
  const [source] = useState(() => new MIDIControllerLiveSource());
  useLayoutEffect(() => {
    source.setOnEvent(onEvent);
  }, [onEvent, source]);
  useLayoutEffect(() => {
    source.setDeviceIds(deviceIds);
  }, [deviceIds, source]);
  useEffect(() => {
    source.start();
    return () => source.stop();
  }, [source]);
  return source;
}

/** Live value of one control; re-renders only when that control's messages arrive. */
export function useMIDIControlLive(source: MIDIControllerLiveSource | undefined, control: MIDIControllerControl): MIDIControlLive {
  const signature = getMIDIControlKeys(control).join(' ');
  const subscribe = useCallback(
    (listener: () => void) => (source && signature ? source.subscribe(signature.split(' '), listener) : () => {}),
    [signature, source],
  );
  const getSnapshot = () => (source ? source.getLive(control) : NO_MIDI_CONTROL_LIVE);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** How many of the given messages have no value from the shown device yet. */
export function useMIDIUnknownCount(source: MIDIControllerLiveSource, keys: readonly string[]): number {
  const signature = keys.join(' ');
  const subscribe = useCallback(
    (listener: () => void) => (signature ? source.subscribe(signature.split(' '), listener) : () => {}),
    [signature, source],
  );
  const getSnapshot = () => keys.reduce((count, key) => count + (source.getValue(key) === null ? 1 : 0), 0);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
