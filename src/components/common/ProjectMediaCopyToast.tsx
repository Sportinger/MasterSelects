import { useEffect, useState, useSyncExternalStore, type PointerEvent } from 'react';
import {
  dismissProjectMediaCopyNotice,
  formatMediaBytes,
  getProjectMediaCopyNotice,
  isQuietProjectMediaCopyNotice,
  subscribeProjectMediaCopyNotice,
  type ProjectMediaCopyNotice,
} from '../../services/project/mediaCopy/projectMediaCopyNotices';
import {
  getMediaLinkDurability,
  isCopyingUndurableMedia,
  setCopyingUndurableMedia,
  subscribeMediaLinkDurability,
} from '../../services/project/mediaCopy/mediaLinkDurability';
import './ProjectMediaCopyToast.css';
import { plural, t } from '../../i18n';

const SUCCESS_VISIBLE_MS = 9000;

async function readFreeBrowserStorage(): Promise<number | null> {
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (!estimate?.quota) return null;
    return Math.max(0, estimate.quota - (estimate.usage ?? 0));
  } catch {
    return null;
  }
}

function describe(notice: ProjectMediaCopyNotice, linkedReason: string): { title: string; text: string } {
  if (notice.failures.length > 0) {
    const first = notice.failures[0];
    const others = notice.failures.length - 1;
    const file = { name: first.name, size: formatMediaBytes(first.bytes) };
    if (first.interrupted) {
      return {
        title: t('Copy into project interrupted'),
        text: others > 0
          ? plural(
            others,
            '{name} ({size}) (and {count} other file) was still being copied when the page closed. Pick it again in Media to bring it back.',
            '{name} ({size}) (and {count} other files) was still being copied when the page closed. Pick it again in Media to bring it back.',
            file,
          )
          : t('{name} ({size}) was still being copied when the page closed. Pick it again in Media to bring it back.', file),
      };
    }
    const failed = { ...file, message: first.message };
    return {
      title: t('Not copied into project'),
      text: others > 0
        ? plural(
          others,
          '{name} ({size}) (and {count} other file) could not be copied: {message}. It works until the page reloads; then it must be picked again.',
          '{name} ({size}) (and {count} other files) could not be copied: {message}. It works until the page reloads; then it must be picked again.',
          failed,
        )
        : t('{name} ({size}) could not be copied: {message}. It works until the page reloads; then it must be picked again.', failed),
    };
  }
  if (notice.pendingFiles > 0) {
    const size = formatMediaBytes(notice.pendingBytes);
    return {
      title: t('Copying into project'),
      text: notice.durabilityFiles > 0
        ? plural(notice.pendingFiles, '{count} file · {size}. {reason}', '{count} files · {size}. {reason}', { size, reason: linkedReason })
        : plural(
          notice.pendingFiles,
          '{count} file · {size}, so they reopen after a reload. You can keep editing; keep this page open until it finishes.',
          '{count} files · {size}, so they reopen after a reload. You can keep editing; keep this page open until it finishes.',
          { size },
        ),
    };
  }
  if (notice.copiedFiles > 0) {
    return {
      title: t('Copied into project'),
      text: plural(
        notice.copiedFiles,
        '{count} file · {size} stored with the project, so they stay available after a reload.',
        '{count} files · {size} stored with the project, so they stay available after a reload.',
        { size: formatMediaBytes(notice.copiedBytes) },
      ),
    };
  }
  return {
    title: t('Linked only'),
    text: plural(
      notice.linkedFiles,
      '{count} file stayed linked by your choice. Pick them again after a reload.',
      '{count} files stayed linked by your choice. Pick them again after a reload.',
    ),
  };
}

function releasePointerFocus(event: PointerEvent<HTMLButtonElement>): void {
  event.currentTarget.blur();
}

/**
 * Says when imports were copied into the project because their links would not
 * survive a reload (e.g. Safari on iPhone/iPad), with the size, and reports
 * copies that failed. Offers to keep future imports linked instead.
 */
export function ProjectMediaCopyToast() {
  const notice = useSyncExternalStore(subscribeProjectMediaCopyNotice, getProjectMediaCopyNotice, () => null);
  const copying = useSyncExternalStore(subscribeMediaLinkDurability, isCopyingUndurableMedia, () => true);
  const durability = useSyncExternalStore(subscribeMediaLinkDurability, getMediaLinkDurability, () => 'unknown' as const);
  const [freeBytes, setFreeBytes] = useState<number | null>(null);
  const settled = notice !== null && notice.pendingFiles === 0;
  const hasFailures = (notice?.failures.length ?? 0) > 0;

  useEffect(() => {
    if (!settled) return;
    let cancelled = false;
    void readFreeBrowserStorage().then((bytes) => { if (!cancelled) setFreeBytes(bytes); });
    return () => { cancelled = true; };
  }, [settled, notice?.copiedBytes]);

  const quiet = isQuietProjectMediaCopyNotice(notice);

  useEffect(() => {
    if (!settled || hasFailures) return;
    // Finished background copies need no success message: they are cleared at once.
    if (quiet) { dismissProjectMediaCopyNotice(); return; }
    const timer = window.setTimeout(dismissProjectMediaCopyNotice, SUCCESS_VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [settled, hasFailures, quiet, notice]);

  if (!notice || quiet) return null;
  const linkedReason = durability === 'not-durable'
    ? t('This browser cannot keep links to files after a reload.')
    : t('These files have no location the project can reopen.');
  const { title, text } = describe(notice, linkedReason);
  const showFree = settled && notice.copiedFiles > 0 && freeBytes !== null;
  // Only copies made for link durability can be avoided by linking; background copies are always made.
  const offerLinking = copying && !hasFailures && notice.durabilityFiles > 0 && (notice.pendingFiles > 0 || notice.copiedFiles > 0);

  return (
    <div className="project-media-copy-toast" role={hasFailures ? 'alert' : 'status'} aria-live="polite">
      <div className="project-media-copy-toast-body">
        <span className="project-media-copy-toast-title">{title}</span>
        <span className="project-media-copy-toast-text">
          {text}
          {showFree && ` ${t('{size} browser storage left.', { size: formatMediaBytes(freeBytes) })}`}
          {!copying && notice.durabilityFiles > 0 && notice.copiedFiles > 0 && ` ${t('Future imports stay linked; change this in Settings › Import.')}`}
        </span>
      </div>
      <div className="project-media-copy-toast-actions">
        {offerLinking && (
          <button
            type="button"
            className="project-media-copy-toast-button"
            title={t('Future imports stay linked and must be picked again after every reload')}
            onPointerUp={releasePointerFocus}
            onClick={() => setCopyingUndurableMedia(false)}
          >
            {t('Link future imports')}
          </button>
        )}
        {settled && (
          <button
            type="button"
            className="project-media-copy-toast-button"
            onPointerUp={releasePointerFocus}
            onClick={dismissProjectMediaCopyNotice}
          >
            {t('Dismiss')}
          </button>
        )}
      </div>
    </div>
  );
}
