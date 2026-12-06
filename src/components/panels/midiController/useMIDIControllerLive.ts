// Live values for the controller picture. One source per panel reads the MIDI input monitor,
// filtered to the shown device, and once per animation frame wakes only the controls whose
// messages arrived: each control subscribes to its own CC or notes, so a moving knob re-renders
// its own ring and nothing else of the panel.
//
// Activity glow: every control has a glow whose strength rises while its messages arrive, stays
// up while they keep coming and fades out slowly after the last one. The level is decayed in an
// animation-frame loop and written straight to the glow element's opacity (no React render, no
// CSS animation that restarts per message).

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
}

export const NO_MIDI_CONTROL_LIVE: MIDIControlLive = { value: null, pressed: false };

/** Glow keeps rising this long after a message, so a knob turned steadily glows steadily. */
export const MIDI_GLOW_HOLD_MS = 120;
/** Rise time constant while messages arrive. */
export const MIDI_GLOW_RISE_MS = 60;
/** Fade from full to off after the last message. */
export const MIDI_GLOW_FADE_MS = 800;

interface GlowActivity {
  level: number;
  lastAt: number;
}

interface GlowRegistration {
  keys: readonly string[];
  element: { style: { opacity: string } };
  shown: number;
}

/** Smoothstep: soft start and end of the fade. */
function easeGlow(level: number): number {
  return level * level * (3 - 2 * level);
}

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
  private readonly activity = new Map<string, GlowActivity>();
  private readonly glows = new Set<GlowRegistration>();
  private glowFrame: number | null = null;
  private lastGlowTick: number | null = null;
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
    if (typeof cancelAnimationFrame === 'function') {
      if (this.frame !== null) cancelAnimationFrame(this.frame);
      if (this.glowFrame !== null) cancelAnimationFrame(this.glowFrame);
    }
    this.frame = null;
    this.glowFrame = null;
    this.lastGlowTick = null;
  }

  /** Lets the source drive one glow element's opacity from the activity of the given messages. */
  registerGlow(keys: readonly string[], element: { style: { opacity: string } }): () => void {
    const registration: GlowRegistration = { keys, element, shown: 0 };
    element.style.opacity = '0';
    this.glows.add(registration);
    if (keys.some((key) => this.activity.has(key))) this.scheduleGlow();
    return () => {
      this.glows.delete(registration);
    };
  }

  /** Current glow level (0–1) of one message, for tests and diagnostics. */
  getGlowLevel(key: string): number {
    return this.activity.get(key)?.level ?? 0;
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
    keys.forEach((key, index) => {
      const stored = getMIDIInputMonitorValue(key);
      if (!stored || !acceptsMIDISource(this.deviceIds, stored.sourceId)) return;
      if (index === 0 && control.message) value = stored.value;
      pressed ||= stored.pressed;
    });
    const cacheKey = `${control.id}|${keys.join(',')}`;
    const cached = this.snapshots.get(cacheKey);
    if (cached && cached.value === value && cached.pressed === pressed) return cached;
    const next = { value, pressed };
    this.snapshots.set(cacheKey, next);
    return next;
  }

  private readonly handleEvent = (event: MIDIInputMonitorEvent): void => {
    if (!acceptsMIDISource(this.deviceIds, event.sourceId)) return;
    this.onEvent?.(event);
    // A Note Off only releases the button; the glow belongs to the press.
    if (event.kind !== 'note-off') this.markActivity(event.key);
    this.dirty.add(event.key);
    this.schedule();
  };

  private markActivity(key: string): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const current = this.activity.get(key);
    if (current) current.lastAt = now;
    else this.activity.set(key, { level: 0, lastAt: now });
    this.scheduleGlow();
  }

  private scheduleGlow(): void {
    if (this.glowFrame !== null || typeof requestAnimationFrame !== 'function') return;
    this.glowFrame = requestAnimationFrame(this.tickGlow);
  }

  private readonly tickGlow = (now: number): void => {
    this.glowFrame = null;
    const dt = this.lastGlowTick === null ? 16 : Math.min(100, Math.max(0, now - this.lastGlowTick));
    this.lastGlowTick = now;
    for (const [key, entry] of this.activity) {
      if (now - entry.lastAt < MIDI_GLOW_HOLD_MS) {
        entry.level += (1 - entry.level) * (1 - Math.exp(-dt / MIDI_GLOW_RISE_MS));
      } else {
        entry.level = Math.max(0, entry.level - dt / MIDI_GLOW_FADE_MS);
        if (entry.level === 0) this.activity.delete(key);
      }
    }
    for (const glow of this.glows) {
      let level = 0;
      for (const key of glow.keys) level = Math.max(level, this.activity.get(key)?.level ?? 0);
      const shown = easeGlow(level);
      if (Math.abs(shown - glow.shown) < 0.004 && !(shown === 0 && glow.shown !== 0)) continue;
      glow.shown = shown;
      glow.element.style.opacity = shown === 0 ? '0' : shown.toFixed(3);
    }
    if (this.activity.size > 0) this.scheduleGlow();
    else this.lastGlowTick = null;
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

/** Registers a glow element (by ref) whose opacity follows the control's activity. */
export function useMIDIControlGlow<T extends SVGElement | HTMLElement>(
  source: MIDIControllerLiveSource | undefined,
  control: MIDIControllerControl,
): (element: T | null) => void {
  const signature = getMIDIControlKeys(control).join(' ');
  return useCallback((element: T | null) => {
    if (!element || !source || !signature) return undefined;
    return source.registerGlow(signature.split(' '), element);
  }, [signature, source]);
}
