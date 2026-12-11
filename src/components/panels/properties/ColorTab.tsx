import { useEffect, useState } from 'react';

import { useDockStore } from '../../../stores/dockStore';
import { usePreparedColorGrade } from '../color/usePreparedColorGrade';
import { useTimelineStore } from '../../../stores/timeline';
import {
  ensureColorCorrectionState,
  getEditableColorNodes,
} from '../../../types/colorCorrection';
import { ColorToolDock, type ColorAuxMode } from '../color-workspace/ColorToolDock';
import { ColorCameraGradeToggle } from './ColorCameraGradeToggle';
import { ColorDataLevelsToggle } from './ColorDataLevelsToggle';
import { ColorLabelGroupInfo } from './ColorLabelGroupInfo';
import { useColorWindowTarget } from '../../preview/colorWindowOverlay/colorWindowTarget';
import '../color-workspace/ColorWorkspacePanel.css';
import './ColorTab.css';
import { t } from '../../../i18n';

interface ColorTabProps {
  clipId: string;
}

export function ColorTab({ clipId }: ColorTabProps) {
  const [auxMode, setAuxMode] = useState<ColorAuxMode>('scopes');
  const clip = useTimelineStore(state => state.clips.find(candidate => candidate.id === clipId));
  const selectColorNode = useTimelineStore(state => state.selectColorNode);
  const activatePanelType = useDockStore(state => state.activatePanelType);
  const colorState = ensureColorCorrectionState(clip?.colorCorrection);
  const editableNodes = getEditableColorNodes(colorState);
  const selectedNode = editableNodes.find(node => node.id === colorState.ui.selectedNodeId)
    ?? editableNodes[0];
  usePreparedColorGrade(clipId);
  // The preview shows the selected node's window while this tab is open.
  const setWindowTarget = useColorWindowTarget(state => state.setClipId);
  const releaseWindowTarget = useColorWindowTarget(state => state.release);
  useEffect(() => {
    setWindowTarget(clipId);
    return () => releaseWindowTarget(clipId);
  }, [clipId, releaseWindowTarget, setWindowTarget]);
  const openAuxPanel = (mode: ColorAuxMode) => {
    setAuxMode(mode);
    activatePanelType(mode === 'scopes' ? 'color-scopes' : 'color-keyframes');
  };

  return (
    <div className="properties-tab-content color-tab properties-color-controls">
      <ColorCameraGradeToggle clipId={clipId} />
      <ColorDataLevelsToggle clipId={clipId} />
      <ColorLabelGroupInfo clipId={clipId} />
      <div className="properties-color-node-picker">
        <label htmlFor={`properties-color-node-${clipId}`}>{t('Correction node')}</label>
        <select
          aria-label={t('Correction node')}
          disabled={editableNodes.length <= 1}
          id={`properties-color-node-${clipId}`}
          onChange={(event) => selectColorNode(clipId, event.currentTarget.value)}
          value={selectedNode?.id ?? ''}
        >
          {editableNodes.length === 0 && <option value="">{t('No correction nodes')}</option>}
          {editableNodes.map((node, index) => (
            <option key={node.id} value={node.id}>
              {t('{index}. {name} · {kind}', { index: index + 1, name: node.name || t('Correction'), kind: node.type === 'wheels' ? t('Wheels') : t('Primary') })}
            </option>
          ))}
        </select>
      </div>

      <div className="properties-color-controls-content">
        <ColorToolDock
          auxMode={auxMode}
          clipId={clipId}
          clipName={clip?.name ?? t('Selected clip')}
          onAuxModeChange={openAuxPanel}
        />
      </div>
    </div>
  );
}
