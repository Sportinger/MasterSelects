import { useEffect, useRef } from 'react';
import { IconAdjustmentsHorizontal } from '@tabler/icons-react';
import { TimelineControls } from '../TimelineControls';
import type { TimelineControlsProps } from '../types';
import { useLegacyTransitionCompositionUpgrade } from '../hooks/useLegacyTransitionCompositionUpgrade';
import type { TimelineCurveMode } from '../../../stores/timeline/viewPreferences';
import { useSettingsStore } from '../../../stores/settingsStore';
import '../TimelineSidebar.css';
import { t } from '../../../i18n';
import { tr } from '../../../i18n/rich';

interface TimelineSidebarProps {
  onToggleTimelineCurveMode: () => void;
  timelineControlsProps: Omit<TimelineControlsProps, 'variant'>;
  timelineCurveMode: TimelineCurveMode;
}

/** A ruler-edge handle opens the timeline's secondary controls over its right side. */
export function TimelineSidebar({
  onToggleTimelineCurveMode,
  timelineControlsProps,
  timelineCurveMode,
}: TimelineSidebarProps) {
  const open = useSettingsStore(state => state.compactTimelineSidebarOpen);
  const setOpen = useSettingsStore(state => state.setCompactTimelineSidebarOpen);
  const setCompactTimelineToolbar = useSettingsStore(state => state.setCompactTimelineToolbar);
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const upgradeSources = useLegacyTransitionCompositionUpgrade();

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      document.querySelector<HTMLButtonElement>('.dock-tab-timeline-settings')?.focus();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open]);

  return (
    <div className="timeline-sidebar" ref={containerRef}
      onPointerDown={event => event.stopPropagation()}
    >
      {open && (
        <div ref={panelRef} id="timeline-compact-settings-panel" role="dialog" aria-label={t('Timeline settings')} className="timeline-sidebar-panel">
          <div className="timeline-sidebar-heading">{tr('Timeline {settings}', { settings: <span>{t('Settings')}</span> })}</div>
          <TimelineControls variant="utility" {...timelineControlsProps} />
          <div className="timeline-sidebar-section">
            <span className="timeline-sidebar-label">{t('Zoom')}</span>
            <TimelineControls variant="zoom" {...timelineControlsProps} />
          </div>
          <div className="timeline-sidebar-section">
            <span className="timeline-sidebar-label">{t('Editor')}</span>
            <button
              aria-label={t('Toggle Timeline and Graph view')}
              aria-pressed={timelineCurveMode === 'graph'}
              className={`timeline-curve-mode-toggle${timelineCurveMode === 'graph' ? ' active' : ''}`}
              data-guided-target="button:timeline-graph-toggle"
              type="button"
              onClick={onToggleTimelineCurveMode}
              title={t('Toggle Timeline / Graph view (G)')}
            >
              <span>{timelineCurveMode === 'graph' ? t('Graph') : t('Timeline')}</span><kbd>G</kbd>
            </button>
          </div>
          <div className="timeline-sidebar-section">
            <span className="timeline-sidebar-label">{t('Recording')}</span>
            <TimelineControls variant="recording" {...timelineControlsProps} />
          </div>
          <button className="timeline-sidebar-restore" type="button"
            onClick={() => setCompactTimelineToolbar(false)} title={t('Restore the classic timeline toolbar')}>
            <IconAdjustmentsHorizontal size={14} aria-hidden="true" />
            {t('Use classic toolbar')}
          </button>
          {upgradeSources && (
            <button className="btn btn-sm" type="button" onClick={() => void upgradeSources()}>
              {t('Upgrade sources')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
