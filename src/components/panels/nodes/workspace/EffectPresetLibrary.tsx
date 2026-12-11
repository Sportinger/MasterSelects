import { useEffect, useState } from 'react';
import type { Effect } from '../../../../types/effects';
import { useTimelineStore } from '../../../../stores/timeline';
import { readTimelineRuntimeState } from '../../../../services/timeline/timelineRuntimeCoordinator';
import { listEffectPresets, saveEffectPreset, removeEffectPreset, type EffectPreset } from '../../../../services/nodeGraph/effectPresetLibrary';
import { listBuiltInWeavePresets } from '../../../../services/operators/geometry/weavePresets';
import { applyEffectPreset } from '../../../../services/nodeGraph/applyEffectPreset';
import { ResolveInspectorSection } from '../../properties/resolveInspector/ResolveInspectorPrimitives';
import './EffectPresetLibrary.css';
import { t } from '../../../../i18n';

export function EffectPresetLibrary({ clipId, effect, width, locked, onSelectNode }: {
  clipId: string; effect?: Effect; width: number; locked: boolean; onSelectNode: (id: string) => void;
}) {
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [presets, setPresets] = useState<EffectPreset[]>([]);
  useEffect(() => {
    const refresh = () => {
      try { setPresets(listEffectPresets()); }
      catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    };
    refresh();
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);
  const run = (action: () => string) => {
    try { const result = action(); setPresets(listEffectPresets()); setMessage(result); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
  };
  return <aside className="node-workspace-inspector effect-preset-library" style={{ width, minWidth: width }} aria-label={t('Effect presets')}
    onClick={event => { if (event.detail > 0 && event.target instanceof HTMLButtonElement) event.target.blur(); }}>
    <div className="node-workspace-inspector-header"><h3>{t('Effect presets')}</h3><p>{t('Save a customized effect and reuse independent copies across projects in this browser.')}</p></div>
    <ResolveInspectorSection title={t('Save a copy')} indicator="none">
      <p className="face-cable-hint">{effect ? t('Selected: {name}', { name: effect.name }) : t('Select an effect or a node inside its graph.')}</p>
      <form onSubmit={event => { event.preventDefault(); run(() => {
        const current = readTimelineRuntimeState(useTimelineStore).clips.find(clip => clip.id === clipId)?.effects.find(candidate => candidate.id === effect?.id);
        if (!current) throw new Error(t('Select an effect to save.'));
        saveEffectPreset(current, name); setName(''); return t('Effect preset saved.');
      }); }}>
        <input className="operator-group-name" aria-label={t('Effect preset name')} placeholder={t('Preset name')} maxLength={80} value={name} onChange={event => setName(event.target.value)} />
        <button type="submit" disabled={!effect || !name.trim()}>{t('Save effect copy')}</button>
      </form>
      <p className="face-cable-hint">{t('Includes parameters and the internal node graph. Clip animation and external media are not copied.')}</p>
    </ResolveInspectorSection>
    <ResolveInspectorSection title={t('Weave presets')} indicator="none">
      <p className="face-cable-hint">{t('Built-in studies. Add an editable copy to the selected clip.')}</p>
      {listBuiltInWeavePresets().map(preset => <div className="effect-preset-entry" key={preset.id}>
        <span title={t(preset.label)}>{t(preset.label)}</span>
        <button type="button" disabled={locked} aria-label={t('Add {name}', { name: t(preset.label) })} onClick={() => run(() => {
          onSelectNode(applyEffectPreset(clipId, preset)); return t('Added {name}.', { name: t(preset.label) });
        })}>{t('Add copy')}</button>
      </div>)}
    </ResolveInspectorSection>
    <ResolveInspectorSection title={t('Saved effects')} indicator="none">
      {!presets.length && <p className="face-cable-hint">{t('No saved effects yet.')}</p>}
      {presets.map(preset => <div className="effect-preset-entry" key={preset.id}>
        <span title={preset.label}>{preset.label}</span>
        <button type="button" disabled={locked} aria-label={t('Add {name}', { name: preset.label })} onClick={() => run(() => {
          onSelectNode(applyEffectPreset(clipId, preset)); return t('Added {name}.', { name: preset.label });
        })}>{t('Add copy')}</button>
        <button type="button" aria-label={t('Delete preset {name}', { name: preset.label })} onClick={() => run(() => {
          removeEffectPreset(preset.id); return t('Preset deleted. Existing copies are unchanged.');
        })}>{t('Delete')}</button>
      </div>)}
    </ResolveInspectorSection>
    {message && <p className="face-cable-hint" role="status">{message}</p>}
  </aside>;
}
