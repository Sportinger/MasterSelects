// State of the Advanced export: the person's choices (kept for this page session), the browser
// capabilities at the chosen size, the resulting plan, and the project export presets shared
// with the desktop export panel.
import { useCallback, useMemo, useState } from 'react';
import { useExportLayerNotes } from '../../export/useExportLayerNotes';
import { useExportStore } from '../../../stores/exportStore';
import { useMediaStore } from '../../../stores/mediaStore';
import { useTimelineStore } from '../../../stores/timeline';
import {
  buildPhoneAdvancedPlan,
  createDefaultPhoneAdvancedSettings,
  hasInOutPoints,
  resolveAdvancedFps,
  resolveAdvancedSize,
  resolveSelectionRange,
  type PhoneAdvancedPlan,
  type PhoneAdvancedSettings,
} from './phoneExportAdvancedPlan';
import { exportSettingsToPhone, phoneSpecToExportSettings } from './phoneExportPresetMapping';
import type { PhoneExportBrowserCapabilities } from './phoneExportFormats';
import { usePhoneExportCapabilities } from './usePhoneExportCapabilities';
import { t } from '../../../i18n';

/** Survives closing and reopening the sheet within one page session (not a project setting). */
let rememberedSettings: PhoneAdvancedSettings | null = null;

export interface PhoneAdvancedExport {
  settings: PhoneAdvancedSettings;
  update: (patch: Partial<PhoneAdvancedSettings>) => void;
  plan: PhoneAdvancedPlan;
  capabilities: PhoneExportBrowserCapabilities;
  size: { width: number; height: number };
  inOutAvailable: boolean;
  selectionAvailable: boolean;
  presets: ReadonlyArray<{ id: string; name: string }>;
  selectedPresetId: string | null;
  loadPreset: (presetId: string) => string;
  /** `ok` is true when the preset was saved or updated; `message` says what happened. */
  savePreset: (name: string) => { ok: boolean; message: string };
  deletePreset: (presetId: string) => string;
}

export function usePhoneAdvancedExport(enabled: boolean): PhoneAdvancedExport {
  const composition = useMediaStore((store) => store.compositions.find((c) => c.id === store.activeCompositionId) ?? null);
  const clips = useTimelineStore((store) => store.clips);
  const tracks = useTimelineStore((store) => store.tracks);
  const inPoint = useTimelineStore((store) => store.inPoint);
  const outPoint = useTimelineStore((store) => store.outPoint);
  const selectedClipIds = useTimelineStore((store) => store.selectedClipIds);
  const playhead = useTimelineStore((store) => store.playheadPosition);
  const presets = useExportStore((store) => store.presets);
  const selectedPresetId = useExportStore((store) => store.selectedPresetId);

  const [settings, setSettings] = useState<PhoneAdvancedSettings>(
    () => rememberedSettings ?? createDefaultPhoneAdvancedSettings(composition),
  );
  const update = useCallback((patch: Partial<PhoneAdvancedSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      rememberedSettings = next;
      return next;
    });
  }, []);

  const size = useMemo(
    () => (composition ? resolveAdvancedSize(settings, composition) : { width: 1080, height: 1920, notes: [] }),
    [composition, settings],
  );
  const fps = composition ? resolveAdvancedFps(settings, composition) : 30;
  const capabilities = usePhoneExportCapabilities(size.width, size.height, fps, enabled);

  const layerNotes = useExportLayerNotes(clips);
  const plan = useMemo(() => buildPhoneAdvancedPlan(settings, {
    composition,
    clips,
    tracks,
    inPoint,
    outPoint,
    selectedClipIds,
    playhead,
    capabilities,
    layerNotes,
  }), [capabilities, clips, composition, inPoint, layerNotes, outPoint, playhead, selectedClipIds, settings, tracks]);

  const loadPreset = useCallback((presetId: string) => {
    const preset = useExportStore.getState().presets.find((entry) => entry.id === presetId);
    if (!preset) return t('That preset no longer exists.');
    useExportStore.getState().setSelectedPresetId(presetId);
    const next = exportSettingsToPhone(preset.settings, composition);
    rememberedSettings = next;
    setSettings(next);
    return t('Loaded "{name}".', { name: preset.name });
  }, [composition]);

  const savePreset = useCallback((rawName: string) => {
    const trimmed = rawName.trim();
    if (!trimmed) return { ok: false, message: t('Type a name for the preset first.') };
    if (!plan.supported) return { ok: false, message: t('Cannot save this setup: {reason}', { reason: plan.reason }) };
    const store = useExportStore.getState();
    const saved = store.savePreset(trimmed, phoneSpecToExportSettings(plan.spec, settings.range, store.settings));
    if (!saved) return { ok: false, message: t('The preset could not be saved.') };
    const name = saved.preset.name;
    const selection = settings.range === 'selection';
    const message = saved.overwritten
      ? (selection
        ? t('Updated preset "{name}" (the selected-clips range is not stored in presets).', { name })
        : t('Updated preset "{name}".', { name }))
      : (selection
        ? t('Saved preset "{name}" (the selected-clips range is not stored in presets).', { name })
        : t('Saved preset "{name}".', { name }));
    return { ok: true, message };
  }, [plan, settings.range]);

  const deletePreset = useCallback((presetId: string) => {
    const store = useExportStore.getState();
    const preset = store.presets.find((entry) => entry.id === presetId);
    if (!preset) return t('That preset no longer exists.');
    store.deletePreset(presetId);
    return t('Deleted preset "{name}".', { name: preset.name });
  }, []);

  return {
    settings,
    update,
    plan,
    capabilities,
    size: { width: size.width, height: size.height },
    inOutAvailable: hasInOutPoints(inPoint, outPoint),
    selectionAvailable: resolveSelectionRange(clips, selectedClipIds) !== null,
    presets: presets.map((preset) => ({ id: preset.id, name: preset.name })),
    selectedPresetId,
    loadPreset,
    savePreset,
    deletePreset,
  };
}
