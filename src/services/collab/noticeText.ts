import type { EditReviewItem } from '../../stores/editReviewStore';
import type { OverwrittenValue } from '../../collab/operations/applyOperation';
import { canRestore, type CollabNotice } from './SharedProject';

const REASONS: Partial<Record<string, string>> = {
  role: 'You can view this project, but not edit it.',
  size: 'The change is too large to share.',
  protocol: 'This editor version does not match the room.',
  locked:
    'The cloud copy is read-only until its storage is paid. To keep editing between the devices, choose Back to the devices in People in this project.',
};
/** Steps named after their editor action read like words: `addSolidClip` becomes "Add solid clip". */
const readable = (label: string): string =>
  /^[a-z]+([A-Z0-9][a-z0-9]*)+$/.test(label)
    ? (words => words[0]!.toUpperCase() + words.slice(1))(label.replace(/([A-Z])/g, ' $1').toLowerCase())
    : label;
/** What the author reads when an edit did not end up exactly as made. */
export function describeNotice(notice: CollabNotice): { text: string; detail?: string; restore?: OverwrittenValue[] } {
  const label = readable(notice.kind === 'restore-failed' || notice.kind === 'not-shown' ? '' : notice.label);
  switch (notice.kind) {
    case 'rejected':
      return {
        text: `“${label}” was not applied`,
        detail: REASONS[notice.code] ?? 'Someone changed the same place first.',
      };
    case 'lost':
      return { text: `Part of “${label}” was not applied`, detail: 'Someone removed or replaced what it changed.' };
    case 'overwritten':
      return {
        text: `${notice.by.name}${notice.agent ? '’s assistant' : ''} changed a value you had just set`,
        detail: label,
        ...(notice.values.some(canRestore) ? { restore: notice.values } : {}),
      };
    case 'restore-failed':
      return { text: 'Your value could not be put back', detail: 'What it belonged to is gone.' };
    case 'undo-kept':
      return { text: `${label} kept newer changes of others` };
    case 'not-shown':
      return { text: 'New edits cannot be shown here', detail: 'Nothing is lost. Reload this page to see them.' };
    case 'undo-blocked':
      return {
        text: `${label} is not possible`,
        detail: `Others have built on this edit or use its place. ${label} again to skip it.`,
      };
  }
}

/** What the list of unresolved edits keeps. An undo that left newer values alone did what it should. */
export function reviewOf(
  notice: CollabNotice,
): Omit<EditReviewItem, 'id' | 'at' | 'text' | 'detail' | 'restore'> | null {
  switch (notice.kind) {
    case 'rejected':
      return notice.code === 'role'
        ? null
        : {
            entities: [...new Set([...notice.body.steps.map(step => step.entity), ...notice.entities])],
            ...(notice.code === 'protocol' || notice.code === 'size' ? {} : { again: notice.body }),
          };
    case 'lost':
      return { entities: [...new Set(notice.steps.map(step => step.entity))] };
    case 'overwritten':
      return { entities: [...new Set(notice.values.map(value => value.entity))] };
    default:
      return null;
  }
}
