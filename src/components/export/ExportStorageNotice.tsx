import type { ExportStorageShortfall } from '../../engine/export/exportDiskSpill';
import { t } from '../../i18n';

const gb = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

/** Short notice after an Export click that will not fit into browser storage; the numbers carry it. */
export function ExportStorageNotice({ shortfall }: { shortfall: ExportStorageShortfall }) {
  return (
    <div className="export-error export-storage-notice" role="alert" data-testid="export-storage-notice">
      <div>{t('Not enough space')}</div>
      <div>
        <strong>{gb(shortfall.estimatedBytes)}</strong> needed · <strong>{gb(shortfall.freeBytes)}</strong> free
      </div>
      {shortfall.maxVideoBitrate >= 1_000_000 && (
        <div>Max bitrate <strong>{shortfall.maxVideoBitrate / 1_000_000} Mbps</strong></div>
      )}
    </div>
  );
}
