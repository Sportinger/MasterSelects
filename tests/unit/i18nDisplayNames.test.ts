// Names that are data stay English, while the interface shows them in its language: node graph labels built
// with localizedText(), node kind/runtime chips, built-in layout names, key names, MIDI "Unbound" and dates.
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/i18n', async () => {
  const actual = await vi.importActual<typeof import('../../src/i18n')>('../../src/i18n');
  const { createTranslator } = await vi.importActual<typeof import('../../src/i18n/catalog')>('../../src/i18n/catalog');
  const german = createTranslator('de', {
    'Media ({count})': 'Medien ({count})', '{type} Source': 'Quelle · {type}', 'Custom': 'Eigenes', 'Built-in': 'Eingebaut',
    'Color': 'Farbe', 'Ctrl': 'Strg', 'Shift': 'Umschalt', 'Del': 'Entf', 'key|Home': 'Pos1', 'Unbound': 'Nicht belegt',
    'just now': 'gerade eben', '{minutes} min ago': 'vor {minutes} Min.',
  });
  return { ...actual, t: german.t, tx: german.tx, plural: german.plural, getLanguage: () => 'de' as const,
    formatNumber: (value: number, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat('de', options).format(value) };
});

const { localizedText } = await import('../../src/utils/localizedDetail');
const { nodeKindLabel, nodeRuntimeLabel, nodeText } = await import('../../src/services/nodeGraph/nodeText');
const { dockLayoutDisplayName, FACTORY_DOCK_LAYOUT_NAMES } = await import('../../src/stores/dockStore/panelRegistry');
const { formatMIDINoteBinding } = await import('../../src/types/midi');
const { formatSavedAgo } = await import('../../src/services/project/saveLocations');
const { comboToLabel } = await import('../../src/services/shortcutRegistry');

describe('display names in the interface language', () => {
  it('keeps graph labels English as data and shows their template translated', () => {
    const label = localizedText('Media ({count})', { count: { value: 4, digits: 0 } });
    expect(label).toBe('Media (4)');
    expect(nodeText(label)).toBe('Medien (4)');
    expect(nodeText(localizedText('{type} Source', { type: { name: 'solid' } }))).toBe('Quelle · solid');
  });

  it('translates node kind and runtime chips, and keeps technical runtimes as they are', () => {
    expect(nodeKindLabel('custom')).toBe('Eigenes');
    expect(nodeRuntimeLabel('builtin')).toBe('Eingebaut');
    expect(nodeRuntimeLabel('wgsl')).toBe('wgsl');
  });

  it('translates built-in layout names only, never a name the user gave', () => {
    const colorId = [...FACTORY_DOCK_LAYOUT_NAMES].find(([, name]) => name === 'Color')![0];
    expect(dockLayoutDisplayName({ id: colorId, name: 'Color' })).toBe('Farbe');
    expect(dockLayoutDisplayName({ id: 'saved-1', name: 'Color' })).toBe('Color');
  });

  it('writes key names, the empty MIDI binding and save times in the interface language', () => {
    expect(comboToLabel({ ctrl: true, shift: true, alt: false, key: 'g' })).toBe('Strg+Umschalt+G');
    expect(comboToLabel({ ctrl: false, shift: false, alt: false, key: 'Delete' })).toBe('Entf');
    expect(comboToLabel({ ctrl: false, shift: false, alt: false, key: 'Home' })).toBe('Pos1');
    expect(formatMIDINoteBinding(null)).toBe('Nicht belegt');
    expect(formatSavedAgo(0, 10_000)).toBe('gerade eben');
    expect(formatSavedAgo(0, 5 * 60_000)).toBe('vor 5 Min.');
    expect(formatSavedAgo(Date.UTC(2026, 2, 3), Date.UTC(2026, 5, 1))).toMatch(/März/);
  });
});
