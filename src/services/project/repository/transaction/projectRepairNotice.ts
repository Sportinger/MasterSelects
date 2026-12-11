import { Logger } from '../../../logger';
import { useCollabStore } from '../../../../stores/collabStore';
import { t } from '../../../../i18n';

const log = Logger.create('ProjectRepair');
const reported = new Set<string>();
const domainOf = (key: string): string => key.split('/')[0] ?? '';

/**
 * A list entry of the open project points at an object that is gone, and opening left it out. Said in the editor
 * once per entry, logged, and sent to production diagnostics with the kinds of list and object only (no ids, no
 * content). Nothing is written: every participant of a shared project opens the same state, and the next change of
 * the list stores it without the entry.
 */
export function reportDanglingProjectEntry(listId: string, entityId: string): void {
  const key = `${listId} ${entityId}`;
  if (reported.has(key)) return;
  reported.add(key);
  const kind = domainOf(entityId), list = listId.split('/').at(-1) ?? '';
  log.warn('Project repaired: a list entry pointed to a missing object and was left out', { listId, entityId });
  const id = `project-repair-${kind}`;
  useCollabStore.setState(state => state.messages.some(message => message.id === id) ? state : {
    messages: [...state.messages, { id, text: t('Project repaired: a {kind} that no longer existed was removed from the {list} list', { kind, list }),
      detail: t('An undo in a shared project on version 3.6.9 could leave this entry behind. Nothing else was changed.'), project: true }],
  });
  if (import.meta.env.PROD) {
    void import('../../../diagnostics/diagnosticReporter').then(({ reportRuntimeError }) => reportRuntimeError({
      stage: 'project_dangling_entry', component: 'ProjectRepair',
      message: `Project list ${list} pointed to a missing ${kind}; left out on open`, extra: { list, kind },
    })).catch(() => {});
  }
}
export function resetDanglingProjectEntryReports(): void { reported.clear(); }
