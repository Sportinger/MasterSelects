import { useCallback, useEffect, useState } from 'react';
import {
  checkExportStorage,
  type ExportSizeSettings,
  type ExportStorageShortfall,
} from '../../engine/export/exportDiskSpill';
import { canPickExportFile, pickExportFile, setExportFileTarget } from '../../engine/export/exportFileTarget';

/**
 * Checks browser storage when Export is clicked. An export that will not fit asks for a file on disk and
 * is written straight into it; only when no file can be picked (or the person cancels) does it stop with a
 * short notice next to the button. The notice goes away as soon as the settings change.
 */
export function useExportStorageCheck(settings: ExportSizeSettings | null): {
  storageShortfall: ExportStorageShortfall | null;
  /** Resolves false (and shows the notice) when the export will not fit and no file was picked. */
  confirmExportFits: (filename: string, extension: string) => Promise<boolean>;
} {
  const [storageShortfall, setStorageShortfall] = useState<ExportStorageShortfall | null>(null);
  useEffect(() => { setStorageShortfall(null); }, [settings]);
  const confirmExportFits = useCallback(async (filename: string, extension: string) => {
    setExportFileTarget(null);
    if (!settings) return true;
    const shortfall = await checkExportStorage(settings).catch(() => null);
    if (shortfall && canPickExportFile()) {
      const handle = await pickExportFile(filename, extension);
      if (handle) {
        setExportFileTarget(handle);
        setStorageShortfall(null);
        return true;
      }
    }
    setStorageShortfall(shortfall);
    return !shortfall;
  }, [settings]);
  return { storageShortfall, confirmExportFits };
}
