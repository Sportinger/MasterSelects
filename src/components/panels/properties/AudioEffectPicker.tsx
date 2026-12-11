import { AUDIO_EFFECT_CATEGORY_LABELS, getAllAudioEffects } from '../../../engine/audio/AudioEffectRegistry';
import './AudioEffectsInspector.css';
import { EffectCatalogBrowser } from './EffectCatalogBrowser';
import { AudioEffectTileLabel } from './AudioEffectTileLabel';
import { t } from '../../../i18n';

export function AudioEffectPicker({ onSelect, excludeDescriptorIds, allowAudioMath, title }: {
  onSelect: (id: string) => void;
  excludeDescriptorIds?: ReadonlySet<string>;
  allowAudioMath?: boolean;
  title?: string;
}) {
  const effects = getAllAudioEffects().filter(effect => !excludeDescriptorIds?.has(effect.id)
    && (effect.id !== 'audio-math' || allowAudioMath));
  return <EffectCatalogBrowser entries={effects} title={title} onSelect={onSelect} categoryLabels={AUDIO_EFFECT_CATEGORY_LABELS}
    renderTile={(effect, apply) => <button type="button" className="audio-effect-catalog-tile"
      onClick={apply} title={t('Add {name}', { name: t(effect.name) })} aria-label={t(effect.name)}>
      <AudioEffectTileLabel name={t(effect.name)} />
    </button>} />;
}
