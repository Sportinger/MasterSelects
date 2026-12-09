import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getShortcutRegistry, withShortcutHint } from '../../src/services/shortcutRegistry';
import { useSettingsStore } from '../../src/stores/settingsStore';

vi.unmock('../../src/stores/settingsStore');

// Tooltips name the shortcut the active preset really binds: the loop button once said "(L)",
// while L plays forward and the default preset toggles the loop with Shift+L.
describe('withShortcutHint', () => {
  beforeEach(() => {
    useSettingsStore.setState({ activeShortcutPreset: 'masterselects', shortcutOverrides: {}, customPresets: [] });
  });

  it('names the default binding of the loop toggle', () => {
    expect(withShortcutHint('Loop Off', 'playback.toggleLoop')).toBe('Loop Off (Shift+L)');
  });

  it('follows the active preset and the user overrides', () => {
    useSettingsStore.setState({ activeShortcutPreset: 'premiere' });
    expect(withShortcutHint('Loop Off', 'playback.toggleLoop')).toBe('Loop Off (Ctrl+L)');
    useSettingsStore.setState({ shortcutOverrides: { 'playback.toggleLoop': [] } });
    expect(withShortcutHint('Loop Off', 'playback.toggleLoop')).toBe('Loop Off');
  });
});

describe('tool group keys', () => {
  const press = (key: string, shiftKey: boolean) => new KeyboardEvent('keydown', { key: shiftKey ? key.toUpperCase() : key, shiftKey });
  beforeEach(() => {
    useSettingsStore.setState({ activeShortcutPreset: 'masterselects', shortcutOverrides: {}, customPresets: [] });
  });

  it('cycle backwards with Shift, unless that combination has its own action', () => {
    const registry = getShortcutRegistry();
    expect([registry.matchesBackwards('tool.selectionGroup', press('a', true)), registry.matchesBackwards('tool.selectionGroup', press('a', false))]).toEqual([true, false]);
    expect(registry.matchesBackwards('tool.trimGroup', press('t', true))).toBe(true);
    useSettingsStore.setState({ shortcutOverrides: { 'tool.glue': [{ key: 'a', shift: true }] } });
    expect(registry.matchesBackwards('tool.selectionGroup', press('a', true))).toBe(false);
  });

  it('leaves C free in the After Effects preset, which has no razor', () => {
    useSettingsStore.setState({ activeShortcutPreset: 'aftereffects' });
    expect(withShortcutHint('Blade', 'tool.blade')).toBe('Blade');
  });
});
