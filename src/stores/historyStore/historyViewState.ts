import {
  ProjectBatchExportDataFields,
  ProjectExportStoreDataFields,
  ProjectFileFields,
  ProjectFlashBoardStateFields,
  ProjectUIStateFields,
} from '../../services/project/repository/domains/fieldClassifications';

/**
 * View state never belongs to Undo (decision 2026-12-09): what the repository stores per device ('workspace')
 * stays where the user put it when Undo or Redo restores a snapshot, and changing it alone is no history step.
 * Each history snapshot field below names the repository field it is saved as; historyViewState.test checks that
 * every one is 'workspace' and that no other workspace field of these stores is captured unbound. Track fields
 * come from the classification directly (TRACK_VIEW_FIELDS). Selection is not stored and stays in Undo on purpose.
 */
export const HISTORY_VIEW_FIELDS = {
  'timeline.zoom': ProjectUIStateFields.compositionViewState,
  'timeline.scrollX': ProjectUIStateFields.compositionViewState,
  'dock.layout': ProjectUIStateFields.dockLayout,
  'media.expandedFolderIds': ProjectFileFields.expandedFolderIds,
  'flashboard.composer': ProjectFlashBoardStateFields.composer,
  'export.selectedPresetId': ProjectExportStoreDataFields.selectedPresetId,
  'export.batch.selectedJobId': ProjectBatchExportDataFields.selectedJobId,
} as const;

export type HistoryViewField = keyof typeof HISTORY_VIEW_FIELDS;

/** Drops the view fields of one snapshot slice (`prefix`, e.g. 'timeline') from a restore patch. */
export function withoutHistoryViewFields<T extends object>(prefix: string, patch: T): T {
  const result = { ...patch } as Record<string, unknown>;
  for (const path of Object.keys(HISTORY_VIEW_FIELDS)) {
    const [slice, field, nested] = path.split('.');
    if (slice !== prefix || !field || nested) continue;
    delete result[field];
  }
  return result as T;
}
