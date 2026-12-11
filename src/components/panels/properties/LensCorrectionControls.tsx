import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { EffectControlProps } from '../../../effects/types';
import { LENS_CORRECTION_PARAMS, normalizeLensCorrection } from '../../../effects/distort/lens-correction';
import { CANON_24_105_PROFILE, LENS_PROFILE_OPTIONS } from '../../../effects/distort/lens-correction/lensProfile';
import { getRawPhotoMetadata, isRawImageFile } from '../../../services/rawImage/rawImageDecode';
import type { RawPhotoMetadata } from '../../../services/rawImage/rawPhotoMetadata';
import { useTimelineStore } from '../../../stores/timeline';
import { InspectorSelect } from '../../inspector/InspectorSelect';
import { ResolveInspectorNumberRow } from './resolveInspector/ResolveInspectorNumberRow';
import { ResolveInspectorRow, ResolveInspectorSection } from './resolveInspector/ResolveInspectorPrimitives';
import { EffectKeyframeToggle } from './shared';
import { t } from '../../../i18n';

export function LensCorrectionControls({ params, onChange, clipId, effectInstanceId }: EffectControlProps) {
  const file = useTimelineStore(state => state.clips.find(clip => clip.id === clipId)?.file);
  // Metadata belongs to the file it was read from, so a new file shows nothing until its own read ends.
  const [loaded, setLoaded] = useState<{ file: typeof file; metadata?: RawPhotoMetadata; error?: boolean }>();
  const metadata = loaded?.file === file ? loaded?.metadata : undefined;
  const metadataError = loaded?.file === file && loaded?.error === true;
  const latest = useRef({ params, onChange });
  useEffect(() => { latest.current = { params, onChange }; });
  useEffect(() => {
    let current = true;
    if (file && isRawImageFile(file)) void getRawPhotoMetadata(file).then(value => {
      if (current) setLoaded({ file, metadata: value });
    }).catch(() => { if (current) setLoaded({ file, error: true }); });
    return () => { current = false; };
  }, [file]);
  const p = normalizeLensCorrection(params);
  const profile = params.profile === CANON_24_105_PROFILE ? CANON_24_105_PROFILE : 'manual';
  const change = (key: string, value: number | boolean | string) => onChange({ ...params,
    ...(metadata ? { sourceAspect: metadata.width / metadata.height } : {}), [key]: value });
  const selectProfile = (value: string) => {
    const current = latest.current;
    current.onChange({ ...current.params, profile: value,
      ...(value === CANON_24_105_PROFILE && metadata ? {
        focalLength: Math.max(24, Math.min(105, metadata.focalLength || 24)),
        aperture: Math.max(4, Math.min(22, metadata.aperture || 4)),
        sourceAspect: metadata.width / metadata.height,
      } : value === CANON_24_105_PROFILE ? { sourceAspect: 0 } : {}),
    });
  };
  const vignetteOff = params.vignetteEnabled === false;
  // Fit sets the scale itself: Scale only reappears while it holds a value Fit ignores, so its reset arrow can clear it.
  const fitHidesScale = params.fitFullImage === true && p.scale === 100;
  // Aperture and Focus Distance only shape the profile's vignette: with the Vignette switch off they do nothing.
  const vignetteOnly = (key: string) => vignetteOff && (key === 'aperture' || key === 'focusDistance');
  const rows = (group: string) => Object.entries(LENS_CORRECTION_PARAMS)
    .filter(([key, def]) => def.type === 'number' && !def.hidden && def.group === group && !(key === 'scale' && fitHidesScale))
    .map(([key, def]) => <ResolveInspectorNumberRow key={key} label={def.label}
      disabled={vignetteOnly(key)} title={vignetteOnly(key) ? t('Acts on the vignette, which is switched off') : undefined}
      value={p[key]} defaultValue={def.default as number} min={def.min!} max={def.max!}
      hardMin={def.min!} hardMax={def.max!} step={def.step!} sensitivity={(def.max! - def.min!) / 100}
      decimals={def.step! >= 0.1 ? 1 : 3} suffix={key === 'focalLength' ? 'mm' : key === 'focusDistance' ? 'm' : undefined}
      persistenceKey={`effect.${clipId ?? 'global'}.${effectInstanceId ?? 'lens-correction'}.${key}`}
      onChange={value => change(key, value)}
      keyframeToggle={clipId && effectInstanceId && def.animatable
        ? <EffectKeyframeToggle clipId={clipId} effectId={effectInstanceId} paramName={key} value={p[key]} /> : undefined} />);
  // Pointer activation must not leave a focus ring on selects or buttons (keyboard focus stays visible).
  const blurPointerFocus = (event: PointerEvent) => {
    if (event.target instanceof Element) event.target.closest<HTMLElement>('button, select')?.blur();
  };
  // The shared effect-section layout (as Chroma Key): rows keep label, slider and value on one line in the card.
  return <div className="effects-tab effect-sections" onPointerUp={blurPointerFocus}>
    <ResolveInspectorSection title={t('Lens profile')} indicator="none">
      <ResolveInspectorRow label={t('Lens')}><InspectorSelect ariaLabel={t('Lens profile')} value={profile}
        options={LENS_PROFILE_OPTIONS} onChange={selectProfile} /></ResolveInspectorRow>
      {metadata && <p className="effect-info">{t('{lens} · {focalLength} mm · f/{aperture}', { lens: metadata.lens, focalLength: metadata.focalLength, aperture: metadata.aperture })}</p>}
      {metadataError && <p className="effect-info" role="status">{t('Camera metadata unavailable. Set focal length and aperture below.')}</p>}
      {profile !== 'manual' && <>{rows('profile')}{vignetteOff && <p className="effect-info" role="status">
        {t('Aperture and Focus Distance act on the vignette, which is switched off.')}</p>}<p className="effect-info">
        {t('Lensfun full-frame calibration. Set Sensor Crop for APS-C; 1000 m approximates infinity when focus distance is unknown.')}
      </p></>}
    </ResolveInspectorSection>
    {['geometry', 'chromatic aberration', 'vignette'].map(group => <ResolveInspectorSection
      key={group} title={group === 'geometry' ? t('Geometry') : group === 'vignette' ? t('Vignette') : t('Chromatic aberration')}
      indicator={group === 'vignette' ? 'active' : 'none'} defaultOpen={group === 'geometry'}
      enabled={group === 'vignette' ? params.vignetteEnabled !== false : undefined}
      onEnabledChange={group === 'vignette' ? enabled => change('vignetteEnabled', enabled) : undefined}
    >{group === 'geometry' && <ResolveInspectorRow label={t('Framing')}><InspectorSelect ariaLabel={t('Lens correction framing')}
      value={params.fitFullImage === true ? 'fit' : 'original'}
      options={[{value:'original',label:t('Original size')},{value:'fit',label:t('Fit entire photo')}]}
      onChange={value=>value==='fit'
        ? onChange({ ...params, ...(metadata ? { sourceAspect: metadata.width / metadata.height } : {}), fitFullImage: true, scale: 100 })
        : change('fitFullImage', false)} /></ResolveInspectorRow>}
      {rows(group)}</ResolveInspectorSection>)}
  </div>;
}
