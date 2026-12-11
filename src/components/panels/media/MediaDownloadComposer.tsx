import { useCallback, useMemo, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { openNativeHelperDialog } from '../../common/nativeHelperDialog';
import type { FormatRecommendation } from '../../../services/nativeHelper';
import {
  compactDownloadCodecLabel,
  downloadFormatAudioCodecLabel,
  downloadFormatQueueLabel,
  isAudioOnlyDownloadFormat,
  pickDefaultDownloadFormat,
} from '../../../services/mediaDiscovery/downloadFormats';
import { parseDownloadUrls } from '../../../services/mediaDiscovery/videoUrlDownloads';
import { metadataFromVideoInfo, useMediaDownloadStore } from '../../../stores/mediaDownloadStore';
import { useDownloadUrlPreview } from './urlDownload/useDownloadUrlPreview';
import { msg, plural, t } from '../../../i18n';

const EMPTY_FORMAT_RECOMMENDATIONS: FormatRecommendation[] = [];

interface FormatSelection {
  url: string;
  formatId: string;
}

interface MediaDownloadComposerProps {
  value?: string;
  onValueChange?: (value: string) => void;
  onQueued?: (jobIds: string[]) => void;
  className?: string;
}

export function MediaDownloadComposer({
  value,
  onValueChange,
  onQueued,
  className = '',
}: MediaDownloadComposerProps = {}) {
  const enqueueDownloads = useMediaDownloadStore((state) => state.enqueueDownloads);
  const [internalInput, setInternalInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [formatSelection, setFormatSelection] = useState<FormatSelection | null>(null);
  const input = value ?? internalInput;
  const setInput = useCallback((nextValue: string) => {
    if (value === undefined) {
      setInternalInput(nextValue);
    }
    onValueChange?.(nextValue);
  }, [onValueChange, value]);

  const urls = useMemo(() => parseDownloadUrls(input), [input]);
  const singleUrl = urls.length === 1 && urls[0] ? urls[0] : null;
  const {
    helperConnected,
    loadingFormats,
    info: videoInfo,
    formatError,
  } = useDownloadUrlPreview(singleUrl);
  const recommendations = videoInfo?.recommendations ?? EMPTY_FORMAT_RECOMMENDATIONS;
  const selectedFormat = useMemo(() => (
    (formatSelection?.url === singleUrl
      ? recommendations.find((format) => format.id === formatSelection.formatId)
      : undefined)
    ?? pickDefaultDownloadFormat(recommendations)
  ), [formatSelection, recommendations, singleUrl]);
  const selectedFormatId = selectedFormat?.id ?? null;
  const canQueue = helperConnected
    && urls.length === 1
    && !loadingFormats
    && !formatError
    && Boolean(videoInfo)
    && (recommendations.length === 0 || Boolean(selectedFormat));

  const queueUrls = useCallback(() => {
    if (!helperConnected) {
      setError(t('Native Helper is required for downloads.'));
      return;
    }
    if (urls.length !== 1) {
      setError(urls.length === 0
        ? t('Paste one video URL.')
        : t('Paste one video URL at a time so formats can be selected.'));
      return;
    }
    if (loadingFormats) {
      setError(t('Available formats are still loading.'));
      return;
    }
    if (formatError || !videoInfo) {
      setError(formatError ?? t('Available formats could not be loaded.'));
      return;
    }
    if (recommendations.length > 0 && !selectedFormat) {
      setError(t('Choose a resolution and codec.'));
      return;
    }

    const url = urls[0];
    if (!url) {
      setError(t('Paste one video URL.'));
      return;
    }

    const ids = enqueueDownloads([{
      url,
      formatId: selectedFormat?.id,
      formatLabel: selectedFormat ? downloadFormatQueueLabel(selectedFormat) : msg('Helper default'),
      metadata: metadataFromVideoInfo(url, videoInfo),
    }]);
    if (ids.length > 0) {
      setInput('');
      onQueued?.(ids);
      setError(null);
      setFormatSelection(null);
    } else {
      setError(t('That URL is already queued.'));
    }
  }, [
    enqueueDownloads,
    formatError,
    helperConnected,
    loadingFormats,
    recommendations.length,
    selectedFormat,
    setInput,
    urls,
    videoInfo,
    onQueued,
  ]);

  const handleKeyDown = useCallback((event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      queueUrls();
    }
  }, [queueUrls]);

  const handlePaste = useCallback((event: ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedText = event.clipboardData.getData('text');
    const pastedUrls = parseDownloadUrls(pastedText);
    if (pastedUrls.length > 0) {
      setError(null);
    }
  }, []);

  return (
    <div
      className={`fb-bubble media-download-bubble ${className}`.trim()}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <div className="fb-bubble-main">
        <div className="fb-bubble-prompt media-download-prompt">
          <div className="fb-bubble-row">
            <textarea
              className="fb-bubble-input media-download-input"
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                setError(null);
              }}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder={t('Paste a video URL from YouTube, TikTok, Instagram, X, Vimeo...')}
              rows={3}
            />
            {input && (
              <button
                className="fb-bubble-close"
                type="button"
                onClick={() => {
                  setInput('');
                  setError(null);
                  setFormatSelection(null);
                }}
                title={t('Clear URLs')}
              >
                &times;
              </button>
            )}
          </div>
        </div>
      </div>

      {helperConnected && singleUrl && (
        <div className="media-download-format-panel">
          {loadingFormats && (
            <div className="media-download-format-status">{t('Reading available formats...')}</div>
          )}

          {!loadingFormats && formatError && (
            <div className="fb-audio-warning compact media-download-error">{formatError}</div>
          )}

          {!loadingFormats && videoInfo && (
            <>
              <div className="media-download-video-meta">
                <span className="media-download-video-title" title={videoInfo.title}>{videoInfo.title}</span>
                {videoInfo.uploader && (
                  <span className="media-download-video-uploader">{videoInfo.uploader}</span>
                )}
              </div>

              {recommendations.length > 0 ? (
                <div className="media-download-format-list">
                  {recommendations.map((format) => {
                    const isSelected = selectedFormatId === format.id;
                    const audioOnly = isAudioOnlyDownloadFormat(format);
                    return (
                      <button
                        key={format.id}
                        className={`media-download-format-option ${isSelected ? 'active' : ''}`}
                        type="button"
                        onClick={() => {
                          if (singleUrl) setFormatSelection({ url: singleUrl, formatId: format.id });
                          setError(null);
                        }}
                        aria-pressed={isSelected}
                        title={format.label || downloadFormatQueueLabel(format)}
                      >
                        <span className="media-download-format-title">
                          {format.label || downloadFormatQueueLabel(format)}
                        </span>
                        <span className="media-download-format-codecs">
                          <span>{audioOnly ? t('Audio only') : format.resolution || t('Auto')}</span>
                          {!audioOnly && <span>{compactDownloadCodecLabel(format.vcodec, t('Video'))}</span>}
                          <span>{downloadFormatAudioCodecLabel(format)}</span>
                        </span>
                        <span className="media-download-format-meta">
                          {audioOnly ? t('audio only') : format.needsMerge ? t('merge') : t('single file')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="media-download-format-status">{t('No helper recommendations; default format will be used.')}</div>
              )}
            </>
          )}
        </div>
      )}

      {urls.length > 1 && (
        <div className="fb-audio-warning compact media-download-error">
          {t('Paste one video URL at a time to choose resolution and codec.')}
        </div>
      )}

      {error && (
        <div className="fb-audio-warning compact media-download-error">{error}</div>
      )}

      <div className="fb-bubble-bar media-download-bar">
        <div className="fb-control-stack">
          <div className="fb-pill-group media-download-pill-group">
            <button
              type="button"
              className={`fb-pill media-download-status-pill ${helperConnected ? 'ready' : 'offline'}`}
              onClick={openNativeHelperDialog}
              title={t('Open Native Helper')}
              aria-haspopup="dialog"
            >
              {helperConnected ? t('yt-dlp ready') : t('No helper')}
            </button>
            {urls.length > 0 && (
              <span className="fb-pill media-download-count-pill">
                {plural(urls.length, '{count} URL', '{count} URLs')}
              </span>
            )}
            {singleUrl && loadingFormats && (
              <span className="fb-pill media-download-count-pill">{t('Formats...')}</span>
            )}
            {singleUrl && !loadingFormats && recommendations.length > 0 && (
              <span className="fb-pill media-download-count-pill">
                {plural(recommendations.length, '{count} format', '{count} formats')}
              </span>
            )}
          </div>
          <div className="fb-selected-model-label media-download-label" title={t('Download URL into Media')}>
            {t('Downloads')}
          </div>
        </div>

        <div className="fb-action-stack">
          <button
            className="fb-generate media-download-submit"
            type="button"
            disabled={!canQueue}
            onClick={queueUrls}
            title={t('Queue download')}
          >
            <svg
              className="fb-generate-icon"
              viewBox="0 0 16 16"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"
            >
              <path d="M8 2v7" />
              <path d="m4.8 6.5 3.2 3.2 3.2-3.2" />
              <path d="M3 12.8h10" />
            </svg>
            <span>{t('Download')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
