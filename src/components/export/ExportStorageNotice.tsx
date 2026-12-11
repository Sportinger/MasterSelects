import type { ExportStorageShortfall } from '../../engine/export/exportDiskSpill';
import { t } from '../../i18n';
import { tr } from '../../i18n/rich';

const gb = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

/** Short notice after an Export click that will not fit into browser storage; the numbers carry it. */
export function ExportStorageNotice({ shortfall }: { shortfall: ExportStorageShortfall }) {
  return (
    <div className="export-error export-storage-notice" role="alert" data-testid="export-storage-notice">
      <div>{t('Not enough space')}</div>
      <div>
        {tr('{needed} needed · {free} free', {
          needed: <strong>{gb(shortfall.estimatedBytes)}</strong>,
          free: <strong>{gb(shortfall.freeBytes)}</strong>,
        })}
      </div>
      {shortfall.maxVideoBitrate >= 1_000_000 && (
        <div>{tr('Max bitrate {bitrate}', {
          bitrate: <strong>{t('{value} Mbps', { value: shortfall.maxVideoBitrate / 1_000_000 })}</strong>,
        })}</div>
      )}
    </div>
  );
}
