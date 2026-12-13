import { isLinkedMediaConnectionRunning, subscribeLinkedMediaConnection } from '../../../../services/project/repository/transaction/editorLinkedMediaConnection';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { mediaNeedsRelink } from '../../../../services/project/relinkMedia';
import { subscribeRelinkDialogRequests } from '../../../../services/project/relinkDialogRuntime';
import type { MediaFile } from '../../../../stores/mediaStore';

export function useMediaPanelRelinkStatus(files: readonly MediaFile[]) {
  const [showRelinkDialog, setShowRelinkDialog] = useState(false);
  const checking = useSyncExternalStore(subscribeLinkedMediaConnection, isLinkedMediaConnectionRunning);
  const filesNeedReloadCount = files.filter(mediaNeedsRelink).length;
  const openRelinkDialog = useCallback(() => {
    setShowRelinkDialog(true);
  }, []);
  const closeRelinkDialog = useCallback(() => {
    setShowRelinkDialog(false);
  }, []);

  useEffect(() => subscribeRelinkDialogRequests(openRelinkDialog), [openRelinkDialog]);

  return {
    filesNeedReload: !checking && filesNeedReloadCount > 0,
    filesNeedReloadCount,
    showRelinkDialog: showRelinkDialog && !checking,
    openRelinkDialog,
    closeRelinkDialog,
  };
}
