import type {
  ExportBasicsActions,
  ExportBasicsAudioState,
  ExportBasicsDisplayState,
  ExportBasicsModeState,
  ExportBasicsOptionState,
  ExportBasicsVideoState,
} from './exportBasicsTypes';
import { t } from '../../../i18n';

interface ExportAdvancedAudioSectionProps {
  mode: ExportBasicsModeState;
  display: ExportBasicsDisplayState;
  video: ExportBasicsVideoState;
  audio: ExportBasicsAudioState;
  options: ExportBasicsOptionState;
  actions: ExportBasicsActions;
}

export function ExportAdvancedAudioSection({
  mode,
  display,
  video,
  audio,
  options,
  actions,
}: ExportAdvancedAudioSectionProps) {
  return (
    <div className="export-section export-advanced-section">
      <div className="export-section-header">{t('Advanced Audio')}</div>

      <div className="control-row">
        <label>
            <input
              type="checkbox"
              checked={audio.includeAudio}
              onChange={(e) => actions.setIncludeAudio(e.target.checked)}
              disabled={mode.isGifMode || mode.browserAudioUnavailable}
            />
            {t('Include Audio')}
          </label>
        {mode.isGifMode && (
          <span style={{ color: 'var(--text-secondary)', fontSize: '11px', marginLeft: '8px' }}>
            {t('GIF is silent')}
          </span>
        )}
        {mode.browserAudioUnavailable && (
          <span style={{ color: 'var(--warning)', fontSize: '11px', marginLeft: '8px' }}>
            {t('Not supported')}
          </span>
        )}
      </div>

      {audio.includeAudio && !mode.isGifMode && (
        <>
          <div className="control-row">
            <label>{t('Sample Rate')}</label>
            <select
              value={audio.audioSampleRate}
              onChange={(e) => actions.setAudioSampleRate(Number(e.target.value) as 44100 | 48000)}
            >
              <option value={48000}>{t('48 kHz (Video)')}</option>
              <option value={44100}>{t('44.1 kHz (CD)')}</option>
            </select>
          </div>

          <div className="control-row">
            <label>{t('Audio Quality')}</label>
            {mode.isAudioOnlyMode && audio.audioOnlyFormat === 'wav' ? (
              <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                {t('16-bit PCM')}
              </span>
            ) : (
              <select
                value={audio.audioBitrate}
                onChange={(e) => actions.setAudioBitrate(Number(e.target.value))}
              >
                {options.audioBitratePresets.map((preset) => (
                  <option key={preset.value} value={preset.value}>{preset.label}</option>
                ))}
              </select>
            )}
          </div>

          {(mode.encoder === 'ffmpeg' || mode.isAudioOnlyMode) && (
            <div className="control-row">
              <label>{t('Audio Codec')}</label>
              <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                {mode.isAudioOnlyMode
                  ? display.currentAudioCodecLabel
                  : `${video.ffmpegContainer === 'mov' ? 'AAC' :
                     video.ffmpegContainer === 'mkv' ? 'FLAC' :
                     video.ffmpegContainer === 'avi' ? 'PCM' :
                     video.ffmpegContainer === 'mxf' ? 'PCM' : 'AAC'} (auto)`}
              </span>
            </div>
          )}

          <div className="control-row">
            <label>
              <input
                type="checkbox"
                checked={audio.normalizeAudio}
                onChange={(e) => actions.setNormalizeAudio(e.target.checked)}
              />
              {t('Normalize (prevent clipping)')}
            </label>
          </div>
        </>
      )}
    </div>
  );
}
