import type { EditReviewItem } from '../../stores/editReviewStore';
import type { OverwrittenValue } from '../../collab/operations/applyOperation';
import { canRestore, type CollabNotice } from './SharedProject';
import { msg, t } from '../../i18n';

const REASONS: Partial<Record<string, string>> = {
  role: msg('You can view this project, but not edit it.'),
  size: msg('The change is too large to share.'),
  protocol: msg('This editor version does not match the room.'),
  locked:
    msg('The cloud copy is read-only until its storage is paid. To keep editing between the devices, choose Back to the devices in People in this project.'),
};
/** Steps named after their editor action read like words: `addSolidClip` becomes "Add solid clip". */
const readable = (label: string): string =>
  /^[a-z]+([A-Z0-9][a-z0-9]*)+$/.test(label)
    ? (words => words[0]!.toUpperCase() + words.slice(1))(label.replace(/([A-Z])/g, ' $1').toLowerCase())
    : label;
/** What the author reads when an edit did not end up exactly as made. */
export function describeNotice(notice: CollabNotice): { text: string; detail?: string; restore?: OverwrittenValue[] } {
  // Edit names are kept in English in the shared project (msg() where they are made) and translated here.
  const raw = readable(notice.kind === 'restore-failed' || notice.kind === 'not-shown' ? '' : notice.label),
    label = raw && t(raw);
  switch (notice.kind) {
    case 'rejected':
      return {
        text: t('“{label}” was not applied', { label }),
        detail: REASONS[notice.code] ? t(REASONS[notice.code]!) : t('Someone changed the same place first.'),
      };
    case 'lost':
      return { text: t('Part of “{label}” was not applied', { label }), detail: t('Someone removed or replaced what it changed.') };
    case 'overwritten':
      return {
        text: notice.agent
          ? t('{name}’s assistant changed a value you had just set', { name: notice.by.name })
          : t('{name} changed a value you had just set', { name: notice.by.name }),
        detail: label,
        ...(notice.values.some(canRestore) ? { restore: notice.values } : {}),
      };
    case 'restore-failed':
      return { text: t('Your value could not be put back'), detail: t('What it belonged to is gone.') };
    case 'undo-kept':
      return { text: t('{label} kept newer changes of others', { label }) };
    case 'not-shown':
      return { text: t('New edits cannot be shown here'), detail: t('Nothing is lost. Reload this page to see them.') };
    case 'undo-blocked':
      return {
        text: t('{label} is not possible', { label }),
        detail: t('Others have built on this edit or use its place. {label} again to skip it.', { label }),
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
