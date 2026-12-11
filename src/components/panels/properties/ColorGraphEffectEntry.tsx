import { useEffect, useState, useSyncExternalStore } from 'react';
import type { TimelineClip } from '../../../types/timeline';
import { getActiveColorVersion, getOrderedRuntimeNodes, isColorGradeNode } from '../../../types/colorCorrection';
import { useTimelineStore } from '../../../stores/timeline';
import { useDockStore } from '../../../stores/dockStore';
import { requestNodeWorkspaceView } from '../../../services/nodeGraph/nodeWorkspaceNavigation';
import { ColorNodeParameterControls } from '../color/ColorNodeParameterControls';
import { ResolveInspectorSection } from './resolveInspector/ResolveInspectorPrimitives';
import { ColorWindowQuickControls } from './ColorWindowQuickControls';
import { ColorVersionPicker } from './ColorVersionPicker';
import { InspectorNameRow } from './InspectorNameRow';
import { startBatch, endBatch } from '../../../stores/historyStore';
import { EffectBypassButton } from './EffectBypassButton';
import { ColorNodeScopeButton } from './ColorNodeScopeButton';
import { getCameraGradeStatus } from '../../../services/colorGrades/cameraColorGrade';
import { countLabelGroupPeers } from '../../../types/labelGroupEffects';
import { useColorWindowTarget } from '../../preview/colorWindowOverlay/colorWindowTarget';
import { isEditorRepositoryWritable, subscribeEditorWriteAvailability } from '../../../services/project/repository/transaction/editorWriteAvailability';
import { t } from '../../../i18n';

/** A view of the existing clip grade, not another entry in clip.effects. */
export function ColorGraphEffectEntry({ clip, visualEffectCount }: { clip: TimelineClip; visualEffectCount: number }) {
  const writable = useSyncExternalStore(subscribeEditorWriteAvailability, isEditorRepositoryWritable);
  // How many clips share this clip's grade (whole camera or label group); 0 when it is its own.
  const sharedWith = useTimelineStore(state => {
    if (clip.colorGradeMode === 'remote') return getCameraGradeStatus(clip, state.clips)?.following ?? 0;
    const peers = countLabelGroupPeers(state.clips, clip.id);
    return peers > 0 ? peers + 1 : 0;
  });
  const setEnabled = useTimelineStore(state => state.setColorCorrectionEnabled);
  const setStackIndex = useTimelineStore(state => state.setColorCorrectionStackIndex);
  const removeColor = useTimelineStore(state => state.removeColorCorrection);
  const setNodeEnabled = useTimelineStore(state => state.setColorNodeEnabled);
  const activatePanelType = useDockStore(state => state.activatePanelType);
  const enabled = clip.colorCorrection?.enabled === true;
  const [collapsed, setCollapsed] = useState(!enabled);
  useEffect(() => { if (!enabled) setCollapsed(true); }, [enabled]);
  // While the card is open the preview shows the selected node's window, as in the Color tab.
  const setWindowTarget = useColorWindowTarget(state => state.setClipId);
  const releaseWindowTarget = useColorWindowTarget(state => state.release);
  const selectNode = useTimelineStore(state => state.selectColorNode);
  const addNode = useTimelineStore(state => state.addColorNode);
  const removeNode = useTimelineStore(state => state.removeColorNode);
  const renameNode = useTimelineStore(state => state.renameColorNode);
  useEffect(() => {
    if (collapsed) return;
    setWindowTarget(clip.id);
    return () => releaseWindowTarget(clip.id);
  }, [clip.id, collapsed, releaseWindowTarget, setWindowTarget]);
  if (!clip.colorCorrection && !clip.nodeGraph?.forcedBuiltIns?.includes('color')) return null;
  const version = clip.colorCorrection && getActiveColorVersion(clip.colorCorrection);
  const nodes = version?.nodes.filter(isColorGradeNode) ?? [];
  // Nodes the renderer actually grades (on the path from Input to Output); others are flagged.
  const renderedNodeIds = new Set(version ? getOrderedRuntimeNodes(version).map(node => node.id) : []);
  const stackIndex = Math.min(visualEffectCount, Math.max(0, Math.trunc(clip.colorCorrection?.stackIndex ?? 0)));

  return <div className={`effect-item color-graph-effect-entry ${!enabled ? 'bypassed' : ''}`}
    onPointerUp={event => {
      const button = (event.target as HTMLElement).closest('button');
      if (button && document.activeElement === button) button.blur();
    }}>
    <div className="effect-header">
      <span className="effect-drag-handle color-effect-order" title={t('Color position in the effect stack')}>&#x2630;</span>
      <button type="button" className="effect-collapse-toggle" aria-expanded={!collapsed}
        title={collapsed ? t('Expand Color') : t('Collapse Color')} onClick={() => setCollapsed(value => !value)}>
        <span className="effect-collapse-chevron" aria-hidden="true">{collapsed ? '\u25B6' : '\u25BC'}</span>
        <span className="effect-name">{t('Color')}</span>
      </button>
      <EffectBypassButton enabled={enabled} label={t('Color')} disabled={!writable} onToggle={next => setEnabled(clip.id, next)} />
      <button type="button" className="effect-bypass-btn" aria-label={t('Open Color Graph in Nodes')} title={t('Open Color Graph in Nodes')}
        onClick={() => { requestNodeWorkspaceView(clip.id, 'color'); activatePanelType('node-workspace'); }}>{t('Nodes')}</button>
      <button type="button" className="effect-bypass-btn" disabled={!writable || stackIndex === 0} aria-label={t('Move Color up')}
        title={t('Move Color earlier')} onClick={() => setStackIndex(clip.id, stackIndex - 1)}>&uarr;</button>
      <button type="button" className="effect-bypass-btn" disabled={!writable || stackIndex >= visualEffectCount} aria-label={t('Move Color down')}
        title={t('Move Color later')} onClick={() => setStackIndex(clip.id, stackIndex + 1)}>&darr;</button>
      <button type="button" className="btn btn-sm btn-danger" aria-label={t('Remove Color')} title={t('Remove Color')}
        disabled={!writable}
        onClick={() => removeColor(clip.id)}>&times;</button>
    </div>
    {!collapsed && <div className="effect-params">
      <ColorVersionPicker clip={clip} disabled={!writable || !enabled} />
      {version && nodes.map(node => <ResolveInspectorSection key={`${version.id}:${node.id}`} title={node.name}
        indicator="none" className={`color-node-section${node.enabled === false ? ' is-bypassed' : ''}`}
        headerActions={<>
          {!renderedNodeIds.has(node.id) && <span className="color-node-unconnected" role="status"
            title={t('This node is not on the path from Input to Output in the color graph, so it does not change the picture. Connect it in Nodes.')}>{t('not connected')}</span>}
          <ColorNodeScopeButton clip={clip} node={node} sharedWith={sharedWith} disabled={!writable} />
          <EffectBypassButton enabled={node.enabled !== false} label={node.name} disabled={!writable || !enabled}
            onToggle={next => setNodeEnabled(clip.id, node.id, next)} />
          <button type="button" className="effect-bypass-btn color-node-remove" disabled={!writable || nodes.length < 2}
            aria-label={t('Remove {name}', { name: node.name })} title={nodes.length < 2 ? t('The last correction cannot be removed; bypass it instead') : t('Remove {name}', { name: node.name })}
            onClick={event => { event.stopPropagation(); removeNode(clip.id, node.id); }}>&times;</button>
        </>}>
        <div onPointerDownCapture={() => { if (clip.colorCorrection?.ui?.selectedNodeId !== node.id) selectNode(clip.id, node.id); }}>
        <InspectorNameRow key={node.name} label={t('Name')} ariaLabel={t('Node name')} name={node.name} disabled={!writable}
          onCommit={name => renameNode(clip.id, node.id, name)} />
        <ColorWindowQuickControls clipId={clip.id} versionId={version.id} node={node} disabled={!writable || !enabled || node.enabled === false} />
        <ColorNodeParameterControls clip={clip} versionId={version.id} node={node} disabled={!writable || !enabled || node.enabled === false} />
        </div>
      </ResolveInspectorSection>)}
      {!nodes.length && <p className="effect-info">{version ? t('No correction nodes yet.') : t('Enable Color to initialize the grade.')}</p>}
      {version && <button type="button" className="effect-bypass-btn color-node-add" disabled={!writable}
        title={t('Add a correction after the others (in this version)')} onClick={() => {
          const batch = startBatch('Add color correction');
          try {
            const nodeId = addNode(clip.id, 'primary');
            renameNode(clip.id, nodeId, `Correction ${nodes.length + 1}`);
          } finally { if (batch.opened) endBatch(); }
        }}>{t('+ Correction')}</button>}
    </div>}
  </div>;
}
