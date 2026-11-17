import { useEffect, useState } from 'react';
import {
  checkExportStorage,
  describeExportStorageShortfall,
  type ExportSizeSettings,
} from '../../engine/export/exportDiskSpill';

/** A clear notice when the current export settings will not fit into browser storage, null otherwise. */
export function useExportStorageCheck(settings: ExportSizeSettings | null): string | null {
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!settings) { setNotice(null); return undefined; }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      checkExportStorage(settings).then(
        shortfall => { if (!cancelled) setNotice(shortfall ? describeExportStorageShortfall(shortfall) : null); },
        () => { if (!cancelled) setNotice(null); },
      );
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [settings]);
  return notice;
}
