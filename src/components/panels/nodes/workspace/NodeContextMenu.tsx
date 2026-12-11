import { useMemo, useState } from 'react';
import type { NodeGraphNode } from '../../../../services/nodeGraph';
import { NodeMenuItems, searchNodeMenu, type NodeMenuEntry } from './NodeMenuTree';
import { useMenuAutoClose } from './useMenuAutoClose';
import { t } from '../../../../i18n';

export function NodeContextMenu({
  x,
  y,
  targetNode,
  canDeleteTarget,
  entries,
  error,
  onPublishOutput,
  onClose,
  onDeleteNode,
  deleteActions = [],
}: {
  x: number;
  y: number;
  targetNode: NodeGraphNode | null;
  canDeleteTarget: boolean;
  /** Clip stages, effects, graph nodes and controls as nested submenus. */
  entries: NodeMenuEntry[];
  /** Reason the last add failed, e.g. a locked track; the menu stays open. */
  error?: string;
  onPublishOutput?: () => void;
  onClose: () => void;
  onDeleteNode: () => void;
  /** Wider deletes for the target, e.g. its whole effect or node group. */
  deleteActions?: ReadonlyArray<{ id: string; label: string; onSelect: () => void }>;
}) {
  const [search, setSearch] = useState('');
  const results = useMemo(() => searchNodeMenu(entries, search), [entries, search]);
  const left = typeof window === 'undefined' ? x : Math.min(x, window.innerWidth - 188);
  const top = typeof window === 'undefined' ? y : Math.min(y, window.innerHeight - 220);
  const autoClose = useMenuAutoClose(onClose, Boolean(search.trim() || error));

  return (
    <div
      className="node-workspace-context-backdrop"
      onClick={onClose}
      onContextMenu={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div
        className="node-workspace-context-menu"
        role="menu"
        aria-label={t('Add node')}
        style={{ left: Math.max(8, left), top: Math.max(8, top) }}
        onClick={(event) => event.stopPropagation()}
        onMouseEnter={autoClose.onMouseEnter}
        onMouseLeave={autoClose.onMouseLeave}
      >
        <input
          className="node-workspace-context-search"
          type="search"
          placeholder={t('Search nodes and effects…')}
          aria-label={t('Search nodes')}
          value={search}
          onChange={(event) => { autoClose.cancel(); setSearch(event.target.value); }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && results.length) results[0].entry.onSelect();
          }}
        />
        {(targetNode || deleteActions.length > 0) && !search && (
          <>
            {targetNode && onPublishOutput && <button type="button" onClick={onPublishOutput}>{t('Show output in timeline')}</button>}
            {targetNode && <button type="button" disabled={!canDeleteTarget} onClick={onDeleteNode}>{t('Delete Node')}</button>}
            {deleteActions.map(action => (
              <button key={action.id} type="button" onClick={action.onSelect}>{action.label}</button>
            ))}
            <div className="node-workspace-context-separator" />
          </>
        )}
        {search.trim() ? <div className="node-workspace-context-results">
          {results.map(({ entry, path }) => (
            <button key={entry.id} type="button" title={entry.title} onClick={entry.onSelect}>
              <span>{entry.label}</span><small className="node-workspace-context-path">{path}</small>
            </button>
          ))}
          {!results.length && <span className="node-workspace-context-empty">{t('No nodes found')}</span>}
        </div> : <>
          <NodeMenuItems entries={entries} />
        </>}
        {error && <p className="node-workspace-context-error" role="alert">{error}</p>}
      </div>
    </div>
  );
}
