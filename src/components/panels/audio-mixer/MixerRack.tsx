import type { AudioEffectInstance, AudioSendState } from '../../../types/audio';
import { formatDbLong } from './audioMixerMath';
import { getEffectName, getEffectRackLabel } from './audioMixerEffects';
import { stopPropagation } from './mixerEventUtils';
import { t, tx } from '../../../i18n';

export function MixerRack({
  effects,
  sends,
  onOpenEffect,
  onAddSend,
  onToggleSend,
}: {
  effects: readonly AudioEffectInstance[];
  sends: readonly AudioSendState[];
  onOpenEffect: (effectId?: string) => void;
  onAddSend?: () => void;
  onToggleSend?: (send: AudioSendState) => void;
}) {
  return (
    <div className="audio-mixer-rack" onPointerDown={stopPropagation}>
      <div className="audio-mixer-rack-group inserts">
        {effects.length === 0 ? (
          <button type="button" className="audio-mixer-rack-slot empty" onClick={() => onOpenEffect()}>
            {t('FX')}
          </button>
        ) : (
          effects.slice(0, 6).map((effect) => (
            <button
              type="button"
              key={effect.id}
              className={`audio-mixer-rack-slot ${effect.enabled === false ? 'bypassed' : ''}`}
              onClick={() => onOpenEffect(effect.id)}
              title={getEffectName(effect)}
            >
              <i />
              <span>{getEffectRackLabel(effect)}</span>
            </button>
          ))
        )}
        {effects.length > 6 && (
          <button type="button" className="audio-mixer-rack-slot more" onClick={() => onOpenEffect()}>
            {t('+{count} FX', { count: effects.length - 6 })}
          </button>
        )}
      </div>

      <div className="audio-mixer-rack-group sends">
        {sends.slice(0, 3).map((send) => (
          <button
            type="button"
            key={send.id}
            className={`audio-mixer-rack-slot send ${send.enabled === false ? 'bypassed' : ''}`}
            onClick={() => onToggleSend?.(send)}
            title={send.preFader
              ? t('{bus} {gain} pre', { bus: send.targetBusId, gain: formatDbLong(send.gainDb) })
              : t('{bus} {gain} post', { bus: send.targetBusId, gain: formatDbLong(send.gainDb) })}
          >
            <i />
            <span>{send.targetBusId || t('bus')}</span>
          </button>
        ))}
        {onAddSend && (
          <button type="button" className="audio-mixer-rack-slot send-add" onClick={onAddSend}>
            {tx('audio send', 'Send')}
          </button>
        )}
      </div>
    </div>
  );
}
