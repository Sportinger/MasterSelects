import { memo, useCallback, type CSSProperties, type MouseEvent as ReactMouseEvent } from 'react';
import { useTimelineStore } from '../../../stores/timeline';
import {
  clearRuntimeMasterVolumeDbOverride,
  setRuntimeMasterVolumeDbOverride,
} from '../../../services/audio/runtimeAudioParamOverrides';
import type { MasterAudioState } from '../../../types/audio';
import { AudioLevelMeter } from '../../timeline/components/AudioLevelMeter';
import type { FxWindowTarget } from './audioMixerTypes';
import { formatDb, getPreflightStatus } from './audioMixerMath';
import {
  MixerMeterReadout,
  MixerMeterScale,
} from './MixerMeter';
import {
  getMixerRuntimeAudioMeterScope,
  MIXER_METER_VISUAL_FEATURES,
} from './mixerMeterRuntime';
import { MixerFaderResizeHandle, type MixerFaderResizeHandleProps } from './MixerFaderResizeHandle';
import { MixerRack } from './MixerRack';
import { stopPropagation } from './mixerEventUtils';
import { MixerVolumeFader } from './MixerVolumeFader';
import { useMixerFaderDraft } from './useMixerFaderDraft';
import { t } from '../../../i18n';

type MixerCssProperties = CSSProperties & {
  '--strip-color'?: string;
  '--strip-leather-x'?: string;
};

const MIXER_STRIP_TEXTURE_STEP_PX = 83;

function MasterMixerStripComponent({
  masterAudio,
  focused,
  preflightMeasuring,
  onFocus,
  onOpenFx,
  onStaticPreflight,
  onRenderedPreflight,
  leatherIndex,
  faderResizeHandleProps,
}: {
  masterAudio: MasterAudioState;
  focused: boolean;
  preflightMeasuring: boolean;
  onFocus: () => void;
  onOpenFx: (target: FxWindowTarget) => void;
  onStaticPreflight: () => void;
  onRenderedPreflight: () => void;
  leatherIndex: number;
  faderResizeHandleProps: MixerFaderResizeHandleProps;
}) {
  const meterScope = getMixerRuntimeAudioMeterScope('master');
  const status = getPreflightStatus(masterAudio.exportPreflight);
  const measurement = masterAudio.exportPreflight?.measurement;
  const effects = masterAudio.effectStack ?? [];
  const stripStyle: MixerCssProperties = {
    '--strip-color': '#4a9eff',
    '--strip-leather-x': `${-(leatherIndex * MIXER_STRIP_TEXTURE_STEP_PX)}px`,
  };
  const commitMasterVolume = useCallback((volumeDb: number) => {
    useTimelineStore.getState().setMasterAudioVolumeDb(volumeDb);
  }, []);
  const previewMasterVolume = useCallback((volumeDb: number) => {
    setRuntimeMasterVolumeDbOverride(volumeDb);
  }, []);
  const volumeDraft = useMixerFaderDraft(masterAudio.volumeDb, commitMasterVolume, {
    onPreviewValue: previewMasterVolume,
    onPreviewEnd: clearRuntimeMasterVolumeDbOverride,
  });
  const resetMasterVolume = (event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    volumeDraft.commitNow(0);
  };

  return (
    <section
      className={`audio-mixer-strip master ${focused ? 'focused' : ''} ${masterAudio.limiterEnabled ? 'limited' : ''}`}
      style={stripStyle}
      onPointerDown={(event) => {
        if (event.button === 0) {
          onFocus();
        }
      }}
    >
      <div className="audio-mixer-strip-color" aria-hidden="true" />

      <div className="audio-mixer-strip-name">
        <strong>{t('Master')}</strong>
        <span>{t('bus')}</span>
      </div>

      <MixerRack
        effects={effects}
        sends={[]}
        onOpenEffect={(effectId) => {
          onFocus();
          onOpenFx({ scope: 'master', effectId });
        }}
      />

      <div className="audio-mixer-master-readout">
        <span>{t('LUFS {value}', { value: measurement?.integratedLufs?.toFixed(1) ?? masterAudio.targetLufs?.toFixed(1) ?? '-' })}</span>
        <span>{t('TP {value}', { value: measurement?.truePeakDbtp?.toFixed(1) ?? masterAudio.truePeakCeilingDb.toFixed(1) })}</span>
        <em className={status.className}>{status.label}</em>
      </div>

      <label className="audio-mixer-limiter-row" onPointerDown={stopPropagation}>
        <input
          type="checkbox"
          checked={masterAudio.limiterEnabled}
          onChange={(event) => useTimelineStore.getState().setMasterLimiterEnabled(event.currentTarget.checked)}
        />
        <span>{t('Limiter')}</span>
      </label>

      <div className="audio-mixer-preflight-actions compact" onPointerDown={stopPropagation}>
        <button type="button" onClick={onStaticPreflight}>{t('Check')}</button>
        <button type="button" onClick={onRenderedPreflight} disabled={preflightMeasuring}>
          {preflightMeasuring ? t('Measuring') : t('Measure')}
        </button>
      </div>

      <div className="audio-mixer-value-row">
        <span>{formatDb(volumeDraft.value)}</span>
        <span>{t('TP {value}', { value: masterAudio.truePeakCeilingDb.toFixed(1) })}</span>
      </div>

      <MixerFaderResizeHandle {...faderResizeHandleProps} />

      <div className="audio-mixer-fader-meter master" onPointerDown={stopPropagation}>
        <MixerVolumeFader
          value={volumeDraft.value}
          ariaLabel={t('Master volume')}
          title={t('Double-click to reset volume to 0 dB')}
          onBeginDrag={volumeDraft.beginDrag}
          onEndDrag={volumeDraft.endDrag}
          onChange={volumeDraft.setDraft}
          onDoubleClick={resetMasterVolume}
        />
        <AudioLevelMeter
          streamScope={meterScope}
          streamFeatures={MIXER_METER_VISUAL_FEATURES}
          label={t('Master level')}
          className="audio-mixer-meter"
          orientation="vertical"
          display="stereo"
        />
        <MixerMeterScale />
      </div>

      <div className="audio-mixer-strip-output">
        <span>{t('Master')}</span>
        <MixerMeterReadout scope="master" />
      </div>
    </section>
  );
}

export const MasterMixerStrip = memo(MasterMixerStripComponent, (prev, next) => (
  prev.masterAudio === next.masterAudio
  && prev.focused === next.focused
  && prev.preflightMeasuring === next.preflightMeasuring
  && prev.onOpenFx === next.onOpenFx
  && prev.onStaticPreflight === next.onStaticPreflight
  && prev.onRenderedPreflight === next.onRenderedPreflight
  && prev.leatherIndex === next.leatherIndex
  && prev.faderResizeHandleProps === next.faderResizeHandleProps
));
