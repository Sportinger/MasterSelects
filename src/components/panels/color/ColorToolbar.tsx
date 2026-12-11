import { ListViewIcon, NodeViewIcon, SetAllKeyframesIcon } from './ColorEditorIcons';
import { t } from '../../../i18n';

interface ColorToolbarProps {
  renderedViewMode: 'list' | 'nodes';
  enabled: boolean;
  addNodeDisabled: boolean;
  maxRuntimePrimaryNodes: number;
  onSwitchViewMode: (viewMode: 'list' | 'nodes') => void;
  onToggleEnabled: () => void;
  onSetAllKeyframes: () => void;
  onAddPrimary: () => void;
  onAddWheels: () => void;
  onReset: () => void;
}

export function ColorToolbar({
  renderedViewMode,
  enabled,
  addNodeDisabled,
  maxRuntimePrimaryNodes,
  onSwitchViewMode,
  onToggleEnabled,
  onSetAllKeyframes,
  onAddPrimary,
  onAddWheels,
  onReset,
}: ColorToolbarProps) {
  const addDisabledTitle = t('Realtime graph limit is {count} color nodes', { count: maxRuntimePrimaryNodes });

  return (
    <div className="color-toolbar">
      <div className="color-view-segment" role="tablist" aria-label={t('Color view mode')}>
        <button
          type="button"
          className={`color-view-toggle ${renderedViewMode === 'list' ? 'active' : ''}`}
          onClick={() => onSwitchViewMode('list')}
          title={t('List view')}
          aria-label={t('List view')}
        >
          <ListViewIcon />
        </button>
        <button
          type="button"
          className={`color-view-toggle ${renderedViewMode === 'nodes' ? 'active' : ''}`}
          onClick={() => onSwitchViewMode('nodes')}
          title={t('Node view')}
          aria-label={t('Node view')}
        >
          <NodeViewIcon />
        </button>
      </div>

      <button
        className={!enabled ? 'color-toggle active' : 'color-toggle'}
        type="button"
        onClick={onToggleEnabled}
        title={enabled ? t('Bypass color correction') : t('Enable color correction')}
      >
        {enabled ? t('Bypass') : t('Bypassed')}
      </button>

      <button
        type="button"
        className="color-keyframe-all-button"
        onClick={onSetAllKeyframes}
        title={t('Enable all color stopwatches and set keyframes at the playhead')}
        aria-label={t('Enable all color stopwatches and set keyframes at the playhead')}
      >
        <SetAllKeyframesIcon />
      </button>

      <button
        type="button"
        onClick={onAddPrimary}
        disabled={addNodeDisabled}
        title={addNodeDisabled ? addDisabledTitle : t('Add serial primary node')}
      >
        {t('Add Primary')}
      </button>
      <button
        type="button"
        onClick={onAddWheels}
        disabled={addNodeDisabled}
        title={addNodeDisabled ? addDisabledTitle : t('Add lift gamma gain wheels node')}
      >
        {t('Add Wheels')}
      </button>
      <button type="button" onClick={onReset}>{t('Reset')}</button>

    </div>
  );
}
