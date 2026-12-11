import { useSyncExternalStore, type PointerEvent } from 'react';
import type { EffectControlProps } from '../../types';
import { InspectorSelect } from '../../../components/inspector/InspectorSelect';
import { ResolveInspectorRow, ResolveInspectorSection } from '../../../components/panels/properties/resolveInspector/ResolveInspectorPrimitives';
import { ResolveInspectorNumberRow } from '../../../components/panels/properties/resolveInspector/ResolveInspectorNumberRow';
import { EffectKeyframeToggle } from '../../../components/panels/properties/shared';
import { useTimelineStore } from '../../../stores/timeline';
import { useMediaStore } from '../../../stores/mediaStore';
import { discardEdgeFill, edgeFillJob, generateEdgeFill, subscribeEdgeFillJobs } from './edgeFillGeneration';
import { edgeFillFraming, edgeFillSource } from './edgeFillSource';
import { DEFAULT_EDGE_FILL_SCENE, EDGE_FILL_SCENES, customEdgeFillPrompt } from './edgeFillPrompt';
import { edgeFillArtifacts } from './edgeFillArtifacts';
import '../../../components/panels/properties/perspectiveGuides/PerspectiveGuides.css';
import './AiEdgeFillControls.css';
import { t } from '../../../i18n';

// Pointer activation must not leave a focus ring on selects or buttons (keyboard focus stays visible).
const blurPointerFocus = (event: PointerEvent) => {
  if (event.target instanceof Element) event.target.closest<HTMLElement>('button, select')?.blur();
};

export default function AiEdgeFillControls({ params, onChange, clipId = '', effectInstanceId = '' }: EffectControlProps) {
  const clip = useTimelineStore(state => state.clips.find(item => item.id === clipId));
  const composition = useMediaStore(state => state.compositions.find(item => item.id === state.activeCompositionId));
  const job = useSyncExternalStore(subscribeEdgeFillJobs, () => edgeFillJob(clipId, effectInstanceId));
  useSyncExternalStore(edgeFillArtifacts.subscribe, edgeFillArtifacts.getRevision);
  let sourceError = '', outdated = false, updated = false;
  try {
    if (!clip?.file || clip.source?.type !== 'image') throw new Error(t('Still images only, including CR2.'));
    if (!composition) throw new Error(t('Open the still-image composition first.'));
    const source = edgeFillSource(clip.file, clip.effects, effectInstanceId, edgeFillFraming(clip.transform, composition));
    outdated = !!params.artifactId && params.sourceSignature !== source.signature;
    // Made before an update that redraws this correction (a bug fix): the user changed nothing.
    updated = outdated && source.legacySignature !== source.signature && params.sourceSignature === source.legacySignature;
  } catch (error) { sourceError = error instanceof Error ? error.message : String(error); }
  const artifactId = String(params.artifactId || '');
  const artifactError = edgeFillArtifacts.error(artifactId);
  const pending = !!params.taskId || !!params.requestId || !!job.taskId;
  const scene = String(params.scene ?? DEFAULT_EDGE_FILL_SCENE);
  const sceneChoice = EDGE_FILL_SCENES.find(item => item.scene === scene.trim())?.id ?? 'own';
  const customPrompt = customEdgeFillPrompt(params);
  const locked = job.busy || pending;
  const status = sourceError || job.error || artifactError || (updated
    ? t('Lens Correction draws this setting slightly differently since an update (a bug fix). Regenerate the fill to match it.')
    : outdated ? t('Correction changed. Regenerate the fill to match it.') : job.message);
  const keyframes = (paramName: string, value: number) => clipId && effectInstanceId
    ? <EffectKeyframeToggle clipId={clipId} effectId={effectInstanceId} paramName={paramName} value={value} /> : undefined;
  // The shared effect-section layout (as Lens Correction): rows keep label, control and value on one line in the card.
  return <div className="effects-tab effect-sections ai-edge-fill-card" onPointerUp={blurPointerFocus}>
    <ResolveInspectorSection title={t('Generate')} indicator="none">
      <ResolveInspectorRow label={t('Resolution')}><InspectorSelect ariaLabel={t('AI fill resolution')}
        disabled={locked} value={String(params.resolution || '2K')}
        options={['1K', '2K', '4K'].map(value => ({ value, label: value }))}
        onChange={resolution => onChange({ ...params, resolution })} /></ResolveInspectorRow>
      <ResolveInspectorRow label={t('Scene')}><InspectorSelect ariaLabel={t('AI fill scene')} disabled={locked || !!customPrompt}
        value={sceneChoice} options={[...EDGE_FILL_SCENES.map(item => ({ value: item.id, label: t(item.label) })), { value: 'own', label: t('Own words') }]}
        onChange={id => { const picked = EDGE_FILL_SCENES.find(item => item.id === id); if (picked) onChange({ ...params, scene: picked.scene }); }} /></ResolveInspectorRow>
      {customPrompt === undefined
        ? <ResolveInspectorRow label={t('Scene text')} className="ai-edge-fill-prompt-row"><textarea className="ai-edge-fill-prompt ai-edge-fill-scene" aria-label={t('AI fill scene text')}
          rows={2} value={scene} disabled={locked} placeholder={DEFAULT_EDGE_FILL_SCENE}
          onKeyDown={event => event.stopPropagation()} onChange={event => onChange({ ...params, scene: event.target.value })} /></ResolveInspectorRow>
        : <>
          {/* A full request written in an earlier version is sent as it was until the user goes back to the scene text. */}
          <ResolveInspectorRow label={t('Full prompt')} className="ai-edge-fill-prompt-row"><textarea className="ai-edge-fill-prompt" aria-label={t('AI fill prompt')}
            rows={5} value={customPrompt} disabled={locked}
            onKeyDown={event => event.stopPropagation()} onChange={event => onChange({ ...params, prompt: event.target.value })} /></ResolveInspectorRow>
          <ResolveInspectorRow label={t('Prompt')}><button type="button" className="perspective-action" disabled={locked}
            onClick={() => onChange({ ...params, prompt: '' })}>{t('Use scene text')}</button></ResolveInspectorRow>
          <p className="effect-info">{t('This fill uses a full prompt saved with an earlier version.')}</p>
        </>}
      <ResolveInspectorRow label={t('Fill')}><button type="button" className="perspective-action"
        disabled={job.busy || !!sourceError || !clipId || !effectInstanceId}
        onClick={() => { void generateEdgeFill(clipId, effectInstanceId); }}>
        {job.busy ? t('Generating…') : pending ? t('Resume task') : artifactId ? t('Regenerate fill') : t('Generate fill')}
      </button></ResolveInspectorRow>
      {artifactError && <ResolveInspectorRow label={t('Saved fill')}><button type="button" className="perspective-action"
        onClick={() => edgeFillArtifacts.retry(artifactId)}>{t('Retry loading')}</button></ResolveInspectorRow>}
      {(artifactId || pending) && <ResolveInspectorRow label={t('Reset')}><button type="button" className="perspective-action" disabled={job.busy}
        onClick={() => { void discardEdgeFill(clipId, effectInstanceId); }}>
        {pending ? t('Discard pending task') : t('Clear fill')}</button></ResolveInspectorRow>}
      {status && <p className="effect-info" role="status" aria-live="polite">{status}</p>}
      <p className="effect-info">{t('Nano Banana Pro on Kie.ai, with cloud credits: it receives the corrected photo and a mask of its empty edges. The fill is saved with the project.')}</p>
    </ResolveInspectorSection>
    <ResolveInspectorSection title={t('Blend')} indicator="none">
      <ResolveInspectorNumberRow label={t('Fill Opacity')} value={Number(params.mix ?? 100)} defaultValue={100}
        min={0} max={100} hardMin={0} hardMax={100} step={.1} decimals={1} suffix="%"
        onChange={mix => onChange({ ...params, mix })} keyframeToggle={keyframes('mix', Number(params.mix ?? 100))} />
      <ResolveInspectorNumberRow label={t('Seam Blend')} value={Number(params.seamBlend ?? 12)} defaultValue={12}
        min={0} max={64} hardMin={0} hardMax={64} step={1} suffix="px"
        onChange={seamBlend => onChange({ ...params, seamBlend })} keyframeToggle={keyframes('seamBlend', Number(params.seamBlend ?? 12))} />
    </ResolveInspectorSection>
  </div>;
}
