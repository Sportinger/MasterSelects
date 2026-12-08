import type { OverwrittenValue } from '../../collab/operations/applyOperation';
import { canRestore, type CollabNotice } from './SharedProject';

const REASONS: Partial<Record<string, string>> = {
  role: 'You can view this project, but not edit it.', size: 'The change is too large to share.', protocol: 'This editor version does not match the room.',
};
/** What the author reads when an edit did not end up exactly as made. */
export function describeNotice(notice: CollabNotice): { text: string; detail?: string; restore?: OverwrittenValue[] } {
  switch (notice.kind) {
    case 'rejected': return { text: `“${notice.label}” was not applied`, detail: REASONS[notice.code] ?? 'Someone changed the same place first.' };
    case 'lost': return { text: `Part of “${notice.label}” was not applied`, detail: 'Someone removed or replaced what it changed.' };
    case 'overwritten': return { text: `${notice.by.name} changed a value you had just set`, detail: notice.label, ...(notice.values.some(canRestore) ? { restore: notice.values } : {}) };
    case 'restore-failed': return { text: 'Your value could not be put back', detail: 'What it belonged to is gone.' };
    case 'undo-kept': return { text: `${notice.label} kept newer changes of others` };
    case 'not-shown': return { text: 'New edits cannot be shown here', detail: 'Nothing is lost. Reload this page to see them.' };
    case 'undo-blocked': return { text: `${notice.label} is not possible`, detail: 'Others have built on this edit.' };
  }
}
