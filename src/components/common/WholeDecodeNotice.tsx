import { useEffect, useSyncExternalStore } from 'react';
import { dismissWholeDecodeNotice, getWholeDecodeNotice, subscribeWholeDecodeNotice } from '../../services/audio/decode/wholeDecodeMemory';
import { formatMediaBytes } from '../../services/project/mediaCopy/projectMediaCopyNotices';
import './ProjectMediaCopyToast.css';
import { t } from '../../i18n';

const VISIBLE_MS = 20_000;

/** Says when long audio has to be decoded in one piece and may need more memory than the tab gets. */
export function WholeDecodeNotice() {
  const notice = useSyncExternalStore(subscribeWholeDecodeNotice, getWholeDecodeNotice, () => null);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(dismissWholeDecodeNotice, VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);
  if (!notice) return null;
  return (
    <div className="project-media-copy-toast project-media-copy-toast--top" role="status" aria-live="polite">
      <div className="project-media-copy-toast-body">
        <span className="project-media-copy-toast-title">{t('Long audio needs much memory')}</span>
        <span className="project-media-copy-toast-text">
          {`${notice.name} has ${Math.round(notice.durationSeconds / 60)} minutes of audio in a format that is decoded in one piece. `
            + `This needs about ${formatMediaBytes(notice.memoryBytes)} of memory for a moment. `
            + 'If the tab closes, convert the file to WAV or to MP4 with one AAC track.'}
        </span>
      </div>
      <div className="project-media-copy-toast-actions">
        <button
          type="button"
          className="project-media-copy-toast-button"
          onPointerUp={event => event.currentTarget.blur()}
          onClick={dismissWholeDecodeNotice}
        >
          {t('Dismiss')}
        </button>
      </div>
    </div>
  );
}
