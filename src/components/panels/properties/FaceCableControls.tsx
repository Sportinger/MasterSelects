import { editEffectGraph } from '../../../services/operators/effectGraphEditing';
import { AdditionalOperatorControls } from '../nodes/workspace/OperatorParameters';
import { requestNodeWorkspaceView } from '../../../services/nodeGraph/nodeWorkspaceNavigation';
import { useDockStore } from '../../../stores/dockStore';
import { useFaceCableAnimation } from './useFaceCableAnimation';
import { FaceCableEnvironmentControls } from './FaceCableEnvironmentControls';
import { FaceCableLightControls } from './FaceCableLightControls';
import { cableSimulationOrder } from '../../../services/faceCables/cableConnections';
import { useCablePreview } from '../../../services/faceCables/useCablePreview';
import { useEffect, useRef, useState } from 'react';
import { useTimelineStore } from '../../../stores/timeline';
import { FACE_CABLE_ANCHORS, MAX_FACE_CABLES, isFaceCableConfig, defaultFaceCable, type FaceCableConfig } from '../../../services/faceCables/cableData';
import type { EffectControlProps } from '../../../effects/types';
import { usePreciseFaceTrack } from '../../../services/landmarkTracking/usePreciseFaceTrack';
import './faceCableInspector.css';
import { InspectorSelect } from '../../inspector/InspectorSelect';
import { ResolveInspectorRow, ResolveInspectorSection } from './resolveInspector/ResolveInspectorPrimitives';
import { ResolveInspectorNumberRow } from './resolveInspector/ResolveInspectorNumberRow';
import { bakeFaceCables } from '../../../services/faceCables/bakeFaceCables';
import { t, plural, msg } from '../../../i18n';

/** An anchor's name from the face-cable service, shown in the interface language. */
const anchorLabel = (label: string | undefined): string => (label === undefined ? 'undefined' : t(label));

function readConfigs(value: unknown): FaceCableConfig[] {
  try { const configs = JSON.parse(String(value)); if (Array.isArray(configs) && configs.length && configs.length <= MAX_FACE_CABLES && configs.every(isFaceCableConfig)) return configs.map(c => ({ windZ: 0, windGusts: 0, renderStyle: 'shaded', viscosity: 0, segments: 24, stiffness: 0, lockFrom: true, lockTo: true, showAnchors: true, ...c })); } catch { /* New effect. */ }
  return [defaultFaceCable()];
}
export default function FaceCableEffectControls(props: EffectControlProps) {
  return props.clipId && props.effectInstanceId ? <FaceCableControls key={`${props.clipId}:${props.effectInstanceId}`} clipId={props.clipId} effectId={props.effectInstanceId} /> : <span>{t('Select a timeline clip to configure face cables.')}</span>;
}
export function FaceCableControls({ clipId, effectId, scope = 'all' }: { clipId: string; effectId: string; scope?: 'all' | 'simulation' | 'anchors' | 'render' }) {
  const activatePanelType = useDockStore(state => state.activatePanelType);
  const tracking = usePreciseFaceTrack(clipId);
  const disabled = !tracking.ready || tracking.summary?.status === "tracking" || tracking.summary?.status === "loading";
  const settings = useTimelineStore(state => state.clips.find(c => c.id === clipId)?.effects.find(e => e.id === effectId)?.params.settings);
  const canReuseDepth = useTimelineStore(state => {
    const p = state.clips.find(c => c.id === clipId)?.effects.find(e => e.id === effectId)?.params;
    return Boolean(p?.scene3D && p?.sceneDepth && p?.sceneData);
  });
  const [defaults] = useState(defaultFaceCable);
  const [configs, setConfigs] = useState(() => readConfigs(settings));
  const [selected, setSelected] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [previewEnabled, setPreviewEnabled] = useState(true);
  const [busy, setBusy] = useState(false), [progress, setProgress] = useState(0), [message, setMessage] = useState('');
  const previewStatus = useCablePreview(clipId, effectId, configs, dirty && previewEnabled && !busy && !disabled);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => { const restored = readConfigs(settings); setConfigs(restored); setSelected(index => Math.min(index, restored.length - 1)); }, [settings]);
  useEffect(() => () => controller.current?.abort(), []);
  const cable = configs[Math.min(selected, configs.length - 1)];
  const saveConfigs = (next: FaceCableConfig[]) => {
    try { editEffectGraph(clipId, effectId, 'Edit cable settings', (_, params) => { params.settings = JSON.stringify(next); }); }
    catch (error) { setMessage(String(error)); return; }
    setDirty(true); setConfigs(next);
    setMessage('Settings changed - bake to apply.');
  };
  const edit = (patch: Partial<FaceCableConfig>) => saveConfigs(configs.map((c, i) => i === selected ? { ...c, ...patch } : c));
  const animation = useFaceCableAnimation(clipId, effectId, cable, () => setDirty(true), edit, busy);
  const bake = async (reuseDepth = false) => {
    const abort = new AbortController(); controller.current = abort; setBusy(true); setProgress(0); setMessage(t('Simulating cables…'));
    try { await bakeFaceCables(clipId, effectId, configs, abort.signal, setProgress, setMessage, reuseDepth); setDirty(false); setMessage(plural(configs.length, '{count} cable baked · preview and export', '{count} cables baked · preview and export')); }
    catch (error) { setMessage(abort.signal.aborted ? t('Cancelled; previous cables kept.') : error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); controller.current = null; }
  };
  const numberRow = (key: 'windZ' | 'windGusts' | 'viscosity' | 'segments' | 'stiffness' | 'slack' | 'gravity' | 'damping' | 'width', label: string, min: number, max: number, step: number) => (
    <ResolveInspectorNumberRow key={key} label={t(label)} ariaLabel={t('Cable {name}', { name: t(label) === label ? label.toLowerCase() : t(label) })}
      value={animation.values[key] ?? 0} min={min} max={max} step={step}
      hardMin={key === 'windZ' ? undefined : min}
      hardMax={key === 'segments' ? 96 : ['stiffness', 'viscosity', 'windGusts'].includes(key) ? 1 : undefined} defaultValue={defaults[key] ?? 0}
      disabled={busy} persistenceKey={`face-cables.${effectId}.${key}`}
      keyframeToggle={key === 'segments' ? undefined : animation.toggle(key, t(label))}
      onChange={value => key === 'segments' ? edit({ segments: Math.round(value) }) : animation.change(key, value)} />
  );
  const parentOptions = configs.flatMap((candidate, index) => {
    try {
      cableSimulationOrder(configs.map(c => c.id === cable.id ? { ...c, fromCableId: candidate.id } : c));
      return [{ value: `cable:${candidate.id}`, label: t('Cable {number} midpoint', { number: index + 1 }) }];
    } catch { return []; }
  });
  const hasBranches = configs.some(c => c.fromCableId === cable.id);
  return <div className="face-cable-inspector" onPointerUp={event => {
    if (event.target instanceof Element) event.target.closest<HTMLElement>('button, select, input[type="checkbox"], input[type="color"]')?.blur();
  }}>
    {scope === 'all' && <button type="button" className="node-workspace-primary-action" onClick={() => {
      requestNodeWorkspaceView(clipId, 'general'); activatePanelType('node-workspace');
    }}>{t('Open clip nodes')}</button>}
    {(scope === 'all' || scope === 'anchors') && <ResolveInspectorSection title={t('Connections')}>
      <div className="face-cable-actions" role="group" aria-label={t('Choose cable')}>
        {configs.map((config, index) => <button key={config.id} type="button" disabled={busy}
          aria-pressed={index === selected} onClick={() => setSelected(index)}>
          {config.fromCableId ? t('Cable {number} (branch)', { number: index + 1 }) : t('Cable {number}', { number: index + 1 })}
        </button>)}
      </div>
      <p className="face-cable-hint">{t('Editing cable {number}. Each cable has independent settings and keyframes.', { number: selected + 1 })}</p>
      <ResolveInspectorRow label={t('Cable')}>
        <InspectorSelect ariaLabel={t('Selected cable')} value={String(selected)} disabled={busy} onChange={value => setSelected(Number(value))}
          options={configs.map((config, i) => ({ value: String(i), label: t('{number}: {from} to {to}', {
            number: i + 1,
            from: config.fromCableId
              ? t('Cable {number} midpoint', { number: configs.findIndex(c => c.id === config.fromCableId) + 1 })
              : anchorLabel(FACE_CABLE_ANCHORS[config.from]?.label),
            to: anchorLabel(FACE_CABLE_ANCHORS[config.to]?.label),
          }) }))} />
      </ResolveInspectorRow>
      {(['from', 'to'] as const).map(field => <ResolveInspectorRow key={field} label={field === 'from' ? t('From') : t('To')}>
        <InspectorSelect ariaLabel={field === 'from' ? t('Cable from') : t('Cable to')} value={field === 'from' && cable.fromCableId ? `cable:${cable.fromCableId}` : cable[field]} disabled={busy}
          onChange={value => field === 'from'
            ? edit(value.startsWith('cable:') ? { fromCableId: value.slice(6), lockFrom: true } : { from: value as FaceCableConfig['from'], fromCableId: undefined })
            : edit({ to: value as FaceCableConfig['to'] })}
          options={[...Object.entries(FACE_CABLE_ANCHORS).map(([id, anchor]) => ({ value: id, label: t(anchor.label) })), ...(field === 'from' ? parentOptions : [])]} />
      </ResolveInspectorRow>)}
      <ResolveInspectorRow label={t('Attachment')}>
        <div className="face-cable-checks">
          <label><input type="checkbox" checked={cable.lockFrom ?? true} disabled={busy} onChange={event => edit({ lockFrom: event.target.checked })} />{t('Lock start')}</label>
          <label><input type="checkbox" checked={cable.lockTo ?? true} disabled={busy} onChange={event => edit({ lockTo: event.target.checked })} />{t('Lock end')}</label>
        </div>
      </ResolveInspectorRow>
      <p className="face-cable-hint">{t('Right / left means your own right / left. Ear area uses an approximate face-edge point. Unlocked ends move freely.')}</p>
      <div className="face-cable-actions">
        <button type="button" disabled={busy || configs.length >= MAX_FACE_CABLES} onClick={() => { setDirty(true); saveConfigs([...configs, defaultFaceCable()]); setSelected(configs.length); }}>{t('Add cable')}</button>
        <button type="button" disabled={busy || configs.length >= MAX_FACE_CABLES} onClick={() => {
          setDirty(true);
          saveConfigs([...configs, { ...defaultFaceCable(), fromCableId: cable.id, to: 'rightEar', color: cable.color, width: cable.width, renderStyle: cable.renderStyle }]);
          setSelected(configs.length);
        }}>{t('Branch to right ear')}</button>
        {hasBranches && <span className="face-cable-hint">{t('Remove or reconnect child cables before removing this cable.')}</span>}
        <button type="button" disabled={busy || configs.length <= 1 || hasBranches} onClick={() => { setDirty(true); saveConfigs(configs.filter((_, i) => i !== selected)); setSelected(0); }}>{t('Remove cable')}</button>
      </div>
    </ResolveInspectorSection>}
    {scope === 'all' && <>
      <FaceCableEnvironmentControls clipId={clipId} effectId={effectId} busy={busy} onChange={() => setDirty(true)} />
      <AdditionalOperatorControls clipId={clipId} effectId={effectId} />
      <FaceCableLightControls clipId={clipId} effectId={effectId} busy={busy} onChange={() => setDirty(true)} />
    </>}
    {(scope === 'all' || scope === 'simulation') && <><ResolveInspectorSection title={t('Physics')}>
      {numberRow('segments', msg('Segments'), 4, 96, 1)}
      {numberRow('slack', msg('Length factor'), 1.05, 3, 0.05)}
      {numberRow('stiffness', msg('Stiffness'), 0, 1, 0.05)}
      {numberRow('gravity', msg('Gravity'), 0, 3, 0.1)}
      {numberRow('damping', msg('Damping'), 0.2, 10, 0.2)}
      {numberRow('viscosity', msg('Viscosity'), 0, 1, 0.05)}
    </ResolveInspectorSection>
    <ResolveInspectorSection title={t('Wind')}>
      {numberRow('windZ', msg('Toward camera'), -30, 30, 0.1)}
      {numberRow('windGusts', msg('Gusts'), 0, 1, 0.05)}
      <p className="face-cable-hint">{t('Positive: toward camera. Negative: away. Zero: off.')}</p>
    </ResolveInspectorSection>
    </>}
    {(scope === 'all' || scope === 'render') && <ResolveInspectorSection title={t('Appearance')}>
      <ResolveInspectorRow label={t('Style')}>
        <InspectorSelect ariaLabel={t('Cable appearance')} value={cable.renderStyle ?? 'shaded'} disabled={busy}
          onChange={value => edit({ renderStyle: value })}
          options={[{ value: 'shaded', label: t('Shaded cable') }, { value: 'flat', label: t('Flat line') }]} />
      </ResolveInspectorRow>
      {numberRow('width', msg('Thickness'), 1, 20, 0.5)}
      <ResolveInspectorRow label={t('Color')}><input aria-label={t('Cable color')} type="color" value={cable.color} disabled={busy} onChange={event => edit({ color: event.target.value })} /></ResolveInspectorRow>
      <ResolveInspectorRow label={t('Attachments')}><label className="face-cable-checks"><input type="checkbox" checked={cable.showAnchors ?? true} disabled={busy} onChange={event => edit({ showAnchors: event.target.checked })} />{t('Show rings')}</label></ResolveInspectorRow>
    </ResolveInspectorSection>}
    <div className="face-cable-footer">
      <label className="face-cable-checks"><input type="checkbox" checked={previewEnabled} onChange={event => setPreviewEnabled(event.target.checked)} />{t('Live frame preview')}</label>
      {previewStatus && <p role="status" className="face-cable-hint">{previewStatus}</p>}
      <p className="face-cable-hint">{tracking.ready ? t('Precise face tracking ready. Bake saves changes for playback and export.') : t('Press Track face in the Tracking panel first. Bake saves changes for playback and export.')}</p>
      <div className="face-cable-actions">
        <button type="button" disabled={disabled || busy} onClick={() => void bake()}>{t('Bake cables')}</button>
        {canReuseDepth && <button type="button" disabled={disabled || busy} onClick={() => void bake(true)}>{t('Rebake physics')}</button>}
        {busy && <button type="button" onClick={() => controller.current?.abort()}>{t('Cancel cables')}</button>}
      </div>
      {canReuseDepth && <p className="face-cable-hint">{t('Rebake physics keeps the saved depth and its strength. Use Bake cables after changing the source, timing, tracking or depth strength.')}</p>}
      {busy && <progress aria-label={t('Cable bake progress')} max={1} value={progress} />}
      <output aria-live="polite">{message}{busy ? ` ${Math.round(progress * 100)}%` : ''}</output>
    </div>
  </div>;
}
