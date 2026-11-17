import { useCallback, useEffect, useState } from 'react';
import {
  checkExportStorage,
  type ExportSizeSettings,
  type ExportStorageShortfall,
} from '../../engine/export/exportDiskSpill';

/**
 * Checks browser storage when Export is clicked: an export that will not fit stops right away with a clear
 * notice next to the button instead of a console-only error. The notice goes away as soon as the settings
 * change; nothing is shown while the export is only being set up.
 */
export function useExportStorageCheck(settings: ExportSizeSettings | null): {
  storageShortfall: ExportStorageShortfall | null;
  /** Resolves false (and shows the notice) when the export will not fit. */
  confirmExportFits: () => Promise<boolean>;
} {
  const [storageShortfall, setStorageShortfall] = useState<ExportStorageShortfall | null>(null);
  useEffect(() => { setStorageShortfall(null); }, [settings]);
  const confirmExportFits = useCallback(async () => {
    if (!settings) return true;
    const shortfall = await checkExportStorage(settings).catch(() => null);
    setStorageShortfall(shortfall);
    return !shortfall;
  }, [settings]);
  return { storageShortfall, confirmExportFits };
}
