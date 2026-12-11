import type { ColorNode } from '../../../types/colorCorrection';
import { useTimelineStore } from '../../../stores/timeline';
import { startBatch, endBatch } from '../../../stores/historyStore';
import { DEFAULT_COLOR_WINDOW_PARAMS } from '../../../types/colorWindow';
import { ResolveInspectorRow } from './resolveInspector/ResolveInspectorPrimitives';
import { useColorWindowTarget } from '../../preview/colorWindowOverlay/colorWindowTarget';
import { t, tx } from '../../../i18n';

const SHAPES = [
  { value: 0, label: t('Whole'), title: t('Correct the whole picture') },
  { value: 1, label: t('Ellipse'), title: t('Limit the correction to an ellipse; drag it in the preview') },
  { value: 2, label: t('Rect'), title: t('Limit the correction to a rectangle; drag it in the preview') },
] as const;

function paramOf(node: ColorNode, key: 'windowShape' | 'windowOutside'): number {
  const value = (node.params as Record<string, unknown> | undefined)?.[key];
  return typeof value === 'number' ? value : DEFAULT_COLOR_WINDOW_PARAMS[key];
}

/**
 * Window shape and invert for one correction node, in the compact segmented style of the Effects
 * tab. Choosing a shape selects the node, so the preview shows its window to move and resize.
 */
export function ColorWindowQuickControls({ clipId, versionId, node, disabled }: {
  clipId: string; versionId: string; node: ColorNode; disabled?: boolean;
}) {
  const updateParam = useTimelineStore(state => state.updateColorNodeParam);
  const selectNode = useTimelineStore(state => state.selectColorNode);
  const overlayVisible = useColorWindowTarget(state => state.visible);
  const setOverlayVisible = useColorWindowTarget(state => state.setVisible);
  const shape = Math.round(paramOf(node, 'windowShape'));
  const outside = paramOf(node, 'windowOutside') >= 0.5;
  const apply = (label: string, key: string, value: number) => {
    const batch = startBatch(label);
    selectNode(clipId, node.id);
    updateParam(clipId, versionId, node.id, key, value);
    if (batch.opened) endBatch();
  };
  return (
    <ResolveInspectorRow label={t('Window')} disabled={disabled}
      actions={<button type="button" className={`effect-bypass-btn color-window-visibility${overlayVisible ? ' is-on' : ''}`}
        aria-pressed={overlayVisible} title={overlayVisible ? t('Hide the window outline in the preview') : t('Show the window outline in the preview')}
        aria-label={overlayVisible ? t('Hide window outline') : t('Show window outline')}
        onClick={() => { if (!overlayVisible) selectNode(clipId, node.id); setOverlayVisible(!overlayVisible); }}>
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />{overlayVisible ? <circle cx="12" cy="12" r="3" /> : <line x1="3" y1="3" x2="21" y2="21" />}
        </svg>
      </button>}>
      <div className="effect-mode-toggle color-window-quick" role="group" aria-label={t('{name} window', { name: node.name })}>
        {SHAPES.map(option => (
          <button key={option.value} type="button" disabled={disabled} title={option.title}
            className={`effect-mode-btn${shape === option.value ? ' active' : ''}`} aria-pressed={shape === option.value}
            onClick={() => apply('Color window shape', 'windowShape', option.value)}>{option.label}</button>
        ))}
        <button type="button" disabled={disabled || shape === 0} title={t('Correct the other side of the window')}
          className={`effect-mode-btn${outside ? ' active' : ''}`} aria-pressed={outside}
          onClick={() => apply('Invert color window', 'windowOutside', outside ? 0 : 1)}>{tx('window', 'Invert')}</button>
      </div>
    </ResolveInspectorRow>
  );
}
