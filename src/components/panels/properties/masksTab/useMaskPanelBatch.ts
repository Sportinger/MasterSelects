import { useCallback } from 'react';

import { endBatch, startBatch } from '../../../../stores/historyStore';
import { useTimelineStore } from '../../../../stores/timeline';
import { msg } from '../../../../i18n';

export function useMaskPanelBatch() {
  const setMaskDragging = useTimelineStore.getState().setMaskDragging;

  const handleBatchStart = useCallback(() => {
    startBatch(msg('Adjust mask'));
    setMaskDragging(true);
  }, [setMaskDragging]);

  const handleBatchEnd = useCallback(() => {
    useTimelineStore.getState().invalidateCache();
    useTimelineStore.setState({ maskFeatherPreview: null });
    setMaskDragging(false);
    endBatch();
  }, [setMaskDragging]);

  return { handleBatchEnd, handleBatchStart };
}
