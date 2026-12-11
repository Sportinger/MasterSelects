import { FrameExporter } from '../../../engine/export';
import type { VideoCodec } from '../../../engine/export';
import {
  DNXHR_PROFILES,
  getCodecsForContainer,
  HAP_FORMATS,
  PRORES_PROFILES,
} from '../../../engine/ffmpeg';
import type { DnxhrProfile, FFmpegVideoCodec, HapFormat, ProResProfile } from '../../../engine/ffmpeg';
import { DXV_EXPORT_VARIANTS, dxvExportVariant } from '../exportSettingsState';
import type {
  ExportBasicsActions,
  ExportBasicsDisplayState,
  ExportBasicsModeState,
  ExportBasicsVideoState,
} from './exportBasicsTypes';
import { t } from '../../../i18n';

interface ExportVideoCodecCardProps {
  mode: ExportBasicsModeState;
  display: ExportBasicsDisplayState;
  video: ExportBasicsVideoState;
  actions: ExportBasicsActions;
}

export function ExportVideoCodecCard({
  mode,
  display,
  video,
  actions,
}: ExportVideoCodecCardProps) {
  return (
    <div className="export-field-card export-subcard" data-export-target="video-codec">
      <div className="export-field-head">
        <span>{t('Codec')}</span>
        <strong>{display.currentCodecLabel}</strong>
      </div>
      <div className="export-chip-row">
        {mode.isGifMode ? (
          <span className="export-chip export-chip-static">
            {mode.encoder === 'ffmpeg' ? t('FFmpeg palette') : t('Browser encoder')}
          </span>
        ) : mode.encoder === 'dxv'
          ? DXV_EXPORT_VARIANTS.map((variant) => (
              <button
                key={variant.name}
                type="button"
                className={`export-chip${video.includeAlpha === variant.alpha ? ' is-active' : ''}`}
                onClick={() => {
                  actions.setIncludeAlpha(variant.alpha);
                  if (variant.alpha) actions.setStackedAlpha(false);
                }}
              >
                {variant.name}
              </button>
            ))
          : mode.encoder === 'hap'
          ? HAP_FORMATS.map((format) => (
              <button
                key={format.id}
                type="button"
                className={`export-chip${video.hapFormat === format.id ? ' is-active' : ''}`}
                onClick={() => actions.setHapFormat(format.id as HapFormat)}
              >
                {format.name}
              </button>
            ))
          : mode.isWebCodecsEncoder
            ? FrameExporter.getVideoCodecs(video.containerFormat).map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  className={`export-chip${video.videoCodec === id ? ' is-active' : ''}`}
                  onClick={() => actions.setVideoCodec(id as VideoCodec)}
                  disabled={!video.codecSupport[id]}
                >
                  {label}
                </button>
              ))
            : getCodecsForContainer(video.ffmpegContainer).map((codec) => (
                <button
                  key={codec.id}
                  type="button"
                  className={`export-chip${video.ffmpegCodec === codec.id ? ' is-active' : ''}`}
                  onClick={() => actions.handleFFmpegCodecChange(codec.id as FFmpegVideoCodec)}
                >
                  {codec.name}
                </button>
              ))}
      </div>

      {mode.encoder === 'hap' && !mode.isGifMode && (
        <div className="export-inline-note">
          {HAP_FORMATS.find(({ id }) => id === video.hapFormat)?.description}
          {video.hapFormat === 'hap_alpha' && ` | ${t('Alpha')}`}
        </div>
      )}

      {mode.encoder === 'dxv' && !mode.isGifMode && (
        <div className="export-inline-note">{t(dxvExportVariant(video.includeAlpha).note)}</div>
      )}

      {(mode.encoder === 'ffmpeg' || mode.isGifMode) && display.ffmpegCodecInfo && (
        <div className="export-inline-note">
          {t(display.ffmpegCodecInfo.description)}
          {display.ffmpegCodecInfo.supportsAlpha && ` | ${t('Alpha')}`}
          {display.ffmpegCodecInfo.supports10bit && ` | ${t('10-bit')}`}
        </div>
      )}

      {mode.encoder === 'ffmpeg' && !mode.isGifMode && video.ffmpegCodec === 'prores' && (
        <div className="export-chip-row">
          {PRORES_PROFILES.map((profile) => (
            <button
              key={profile.id}
              type="button"
              className={`export-chip${video.proresProfile === profile.id ? ' is-active' : ''}`}
              onClick={() => actions.setProresProfile(profile.id as ProResProfile)}
            >
              {profile.name}
            </button>
          ))}
        </div>
      )}

      {mode.encoder === 'ffmpeg' && !mode.isGifMode && video.ffmpegCodec === 'dnxhd' && (
        <div className="export-chip-row">
          {DNXHR_PROFILES.map((profile) => (
            <button
              key={profile.id}
              type="button"
              className={`export-chip${video.dnxhrProfile === profile.id ? ' is-active' : ''}`}
              onClick={() => actions.setDnxhrProfile(profile.id as DnxhrProfile)}
            >
              {profile.name}
            </button>
          ))}
        </div>
      )}

    </div>
  );
}
