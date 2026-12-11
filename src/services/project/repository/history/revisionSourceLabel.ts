import { isAgentRequestRevisionSource, isAsyncActionRevisionSource } from '../transaction/historyNavigationPlan';
import { t, tx } from '../../../../i18n';

/** Human label for a revision's source in the History panel. */
export function revisionSourceDisplayLabel(value: string): string {
  // One assistant request's revisions carry 'agent-request:<runId>'; the run id means nothing to a reader.
  if (isAgentRequestRevisionSource(value)) return t('Agent request');
  // The revisions of one async action (an import of several files) carry 'action:<id>': one step, an import.
  if (isAsyncActionRevisionSource(value)) return t('Import');
  const sources: Record<string, string> = { user: tx('history', 'Edit'), gesture: tx('history', 'Edit'), background: t('Background task'),
    'source-identity': t('Media verification'), import: t('Import'), project: t('Project change') };
  if (sources[value]) return sources[value];
  // Any other label is an undo name, marked with msg() where the edit was recorded.
  if (!/^[a-z][A-Za-z0-9_]*$/u.test(value)) return t(value);
  const words = value.replace(/([a-z0-9])([A-Z])/gu, '$1 $2').replace(/_/gu, ' ').toLowerCase();
  return words[0].toUpperCase() + words.slice(1);
}
