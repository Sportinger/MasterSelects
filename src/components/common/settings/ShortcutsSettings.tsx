// ShortcutsSettings — Settings tab for keyboard shortcut management
// Preset selection, searchable shortcut list, key recording, custom presets

import { useState, useCallback, useMemo } from 'react';
import { useSettingsStore } from '../../../stores/settingsStore';
import { ACTION_META, PRESET_LIST, PRESETS } from '../../../services/shortcutPresets';
import { comboToLabel, getShortcutRegistry } from '../../../services/shortcutRegistry';
import type { ShortcutPresetId, ShortcutCategory, ShortcutMap, KeyCombo, ShortcutActionId } from '../../../services/shortcutTypes';
import { ShortcutRecorder } from './ShortcutRecorder';
import './ShortcutsSettings.css';
import { plural, t } from '../../../i18n';

function normalizeBindingSearch(value: string): string {
  return value.toLowerCase()
    .replace(/⌘/g, 'ctrl+')
    .replace(/\b(command|control|cmd|meta)\b/g, 'ctrl')
    .replace(/⌥/g, 'alt+')
    .replace(/\boption\b/g, 'alt')
    .replace(/⇧/g, 'shift+')
    .replace(/→|\barrowright\b/g, 'right')
    .replace(/←|\barrowleft\b/g, 'left')
    .replace(/↑|\barrowup\b/g, 'up')
    .replace(/↓|\barrowdown\b/g, 'down')
    .trim()
    .replace(/\s*\+\s*/g, '+')
    .replace(/\s+/g, '+');
}

const CATEGORIES_ORDER: ShortcutCategory[] = [
  'Playback',
  'Navigation',
  'Editing',
  'Tools',
  'Panels',
  'Preview',
  'Project',
  'History',
  'Masking',
];

// The categories are data (ACTION_META, search); only their headings are translated.
const CATEGORY_LABELS: Record<ShortcutCategory, string> = {
  Playback: t('Playback'),
  Navigation: t('Navigation'),
  Editing: t('Editing'),
  Tools: t('Tools'),
  Panels: t('Panels'),
  Preview: t('Preview'),
  Project: t('Project'),
  History: t('History'),
  Masking: t('Masking'),
};

export function ShortcutsSettings() {
  const {
    activeShortcutPreset,
    shortcutOverrides,
    customPresets,
    setActiveShortcutPreset,
    setShortcutOverride,
    clearShortcutOverride,
    resetShortcutsToPreset,
    saveCustomPreset,
    deleteCustomPreset,
    loadCustomPreset,
  } = useSettingsStore();

  const [search, setSearch] = useState('');
  const [customPresetName, setCustomPresetName] = useState('');

  const registry = getShortcutRegistry();

  // Compute effective map reactively from store state so combos update when preset changes
  const effectiveMap = useMemo((): ShortcutMap => {
    const preset = PRESETS[activeShortcutPreset] || PRESETS.masterselects;
    if (shortcutOverrides) {
      return { ...preset.map, ...shortcutOverrides } as ShortcutMap;
    }
    return { ...preset.map };
  }, [activeShortcutPreset, shortcutOverrides]);

  // Group actions by category, filtered by search
  const groupedActions = useMemo(() => {
    const lowerSearch = search.trim().toLowerCase();
    const bindingSearch = normalizeBindingSearch(search);
    const filtered = ACTION_META.filter((meta) => {
      if (!lowerSearch) return true;
      return (
        meta.label.toLowerCase().includes(lowerSearch) ||
        meta.id.toLowerCase().includes(lowerSearch) ||
        meta.category.toLowerCase().includes(lowerSearch) ||
        (effectiveMap[meta.id] || []).some((combo) => {
          const namedBinding = [
            combo.ctrl ? 'Ctrl' : '', combo.alt ? 'Alt' : '', combo.shift ? 'Shift' : '',
            combo.key || combo.code || '',
          ].filter(Boolean).join('+');
          return [comboToLabel(combo), namedBinding].some((label) => {
            const binding = normalizeBindingSearch(label);
            return bindingSearch.length > 1 && bindingSearch.includes('+')
              ? binding === bindingSearch : binding.includes(bindingSearch);
          });
        })
      );
    });

    const groups: Record<string, typeof filtered> = {};
    for (const cat of CATEGORIES_ORDER) {
      const items = filtered.filter((m) => m.category === cat);
      if (items.length > 0) {
        groups[cat] = items;
      }
    }
    return groups;
  }, [search, effectiveMap]);

  const handlePresetChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
    setActiveShortcutPreset(e.target.value as ShortcutPresetId);
  }, [setActiveShortcutPreset]);

  const handleRecord = useCallback((actionId: ShortcutActionId, combo: KeyCombo) => {
    setShortcutOverride(actionId, [combo]);
  }, [setShortcutOverride]);

  const handleReset = useCallback((actionId: ShortcutActionId) => {
    clearShortcutOverride(actionId);
  }, [clearShortcutOverride]);

  const handleSaveCustom = useCallback(() => {
    const name = customPresetName.trim();
    if (!name) return;
    saveCustomPreset(name);
    setCustomPresetName('');
  }, [customPresetName, saveCustomPreset]);

  const handleLoadCustom = useCallback((name: string) => {
    loadCustomPreset(name);
  }, [loadCustomPreset]);

  const handleDeleteCustom = useCallback((name: string) => {
    deleteCustomPreset(name);
  }, [deleteCustomPreset]);

  const getConflictLabel = useCallback((actionId: ShortcutActionId): string | null => {
    const combos = effectiveMap[actionId] || [];
    if (combos.length === 0) return null;

    for (const combo of combos) {
      const conflicts = registry.findConflicts(actionId, combo);
      if (conflicts.length > 0) {
        const meta = ACTION_META.find((m) => m.id === conflicts[0]);
        return meta?.label || conflicts[0];
      }
    }
    return null;
  }, [effectiveMap, registry]);

  return (
    <div className="settings-category-content shortcut-settings">
      <h2>{t('Keyboard Shortcuts')}</h2>

      {/* Preset Selection */}
      <div className="settings-group">
        <div className="settings-group-title">{t('Preset')}</div>

        <label className="settings-row">
          <span className="settings-label">{t('Active Preset')}</span>
          <select
            value={activeShortcutPreset}
            onChange={handlePresetChange}
            className="settings-select"
          >
            {PRESET_LIST.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>

        {shortcutOverrides && Object.keys(shortcutOverrides).length > 0 && (
          <div className="settings-row">
            <span className="settings-label">
              {plural(Object.keys(shortcutOverrides).length, '{count} custom override(s)', '{count} custom override(s)')}
            </span>
            <button className="settings-button shortcut-reset-all-btn" onClick={resetShortcutsToPreset}>
              {t('Reset All to Preset')}
            </button>
          </div>
        )}
      </div>

      {/* Custom Presets */}
      <div className="settings-group">
        <div className="settings-group-title">{t('Custom Presets')}</div>

        <div className="settings-row shortcut-custom-save">
          <input
            type="text"
            className="settings-input shortcut-preset-name-input"
            placeholder={t('Preset name...')}
            value={customPresetName}
            onChange={(e) => setCustomPresetName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleSaveCustom(); }}
          />
          <button
            className="settings-button"
            onClick={handleSaveCustom}
            disabled={!customPresetName.trim()}
          >
            {t('Save Current')}
          </button>
        </div>

        {customPresets.length > 0 && (
          <div className="shortcut-custom-list">
            {customPresets.map((preset) => (
              <div key={preset.name} className="shortcut-custom-item">
                <span className="shortcut-custom-name">{preset.name}</span>
                <button
                  className="settings-button shortcut-custom-load-btn"
                  onClick={() => handleLoadCustom(preset.name)}
                >
                  {t('Load')}
                </button>
                <button
                  className="settings-button shortcut-custom-delete-btn"
                  onClick={() => handleDeleteCustom(preset.name)}
                >
                  {t('Delete')}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Search */}
      <div className="settings-group">
        <input
          type="text"
          className="settings-input shortcut-search-input"
          placeholder={t('Search shortcuts...')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Shortcut List */}
      <div className="shortcut-list">
        {CATEGORIES_ORDER.map((cat) => {
          const actions = groupedActions[cat];
          if (!actions) return null;

          return (
            <div key={cat} className="shortcut-category-group">
              <div className="shortcut-category-title">{CATEGORY_LABELS[cat] ?? cat}</div>
              {actions.map((meta) => {
                const combos = effectiveMap[meta.id] || [];
                const isOverridden = !!(shortcutOverrides && meta.id in shortcutOverrides);
                const conflict = getConflictLabel(meta.id);

                return (
                  <div
                    key={meta.id}
                    className={`shortcut-row ${isOverridden ? 'shortcut-row--overridden' : ''}`}
                  >
                    <span className="shortcut-action-label">{meta.label}</span>
                    <ShortcutRecorder
                      combos={combos}
                      actionId={meta.id}
                      isOverridden={isOverridden}
                      onRecord={(combo) => handleRecord(meta.id, combo)}
                      onReset={() => handleReset(meta.id)}
                      conflictLabel={conflict}
                    />
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
