// Popover of one controller control: every target it drives (range, invert, damping, remove),
// Assign without touching the hardware, and per-control calibration.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useMIDIStore } from '../../../stores/midiStore';
import { useMIDIControllerStore } from '../../../stores/midiControllerStore';
import { describeMIDILearnTarget, type MIDILearnTarget } from '../../../types/midi';
import {
  armMIDIControllerAssign,
  cancelMIDIControllerAssign,
} from '../../../services/midi/controller/midiControllerAssign';
import { clearMIDIMappingEntry } from '../../../services/midi/controller/midiControllerAssignments';
import { formatMIDIControlMessage } from '../../../services/midi/controller/midiControllerProfiles';
import { MIDIMappingParameterControls } from '../midiMapping/MIDIMappingParameterControls';
import { useParameterRangeDrafts } from '../midiMapping/useParameterRangeDrafts';
import type { MIDIControlDisplay } from './MIDIControllerSurface';
import { useMIDIControlLive, type MIDIControllerLiveSource } from './useMIDIControllerLive';
import { t } from '../../../i18n';

/** What a waiting MIDI learn will bind, without the "Waiting for …" sentence of describeMIDILearnTarget. */
function describeLearnTargetName(target: MIDILearnTarget): string {
  switch (target.kind) {
    case 'transport':
      return target.action === 'playPause' ? t('Play/Pause') : t('Stop');
    case 'slot':
      return target.compositionName
        ? t('{slot} ({composition}) -> Trigger Slot', { slot: target.slotLabel, composition: target.compositionName })
        : t('{slot} -> Trigger Slot', { slot: target.slotLabel });
    case 'parameter':
      // A note-filtered learn keeps its full hint, as before.
      return target.noteFilter ? describeMIDILearnTarget(target) ?? target.label : target.label;
    case 'marker': {
      const marker = target.markerLabel || t('Marker');
      if (target.action === 'playFromMarker') return t('"{marker}" -> Play From Marker', { marker });
      if (target.action === 'jumpToMarkerAndStop') return t('"{marker}" -> Jump To Marker And Stop', { marker });
      return t('"{marker}" -> Jump To Marker', { marker });
    }
  }
}

const SCOPE_LABELS: Record<string, string> = {
  transport: t('Transport'),
  marker: t('Marker'),
  slot: t('Slot'),
  parameter: t('Parameter'),
};

interface MIDIControlPopoverProps {
  display: MIDIControlDisplay;
  liveSource: MIDIControllerLiveSource;
  /** Anchor rectangle relative to the popover's positioned container. */
  anchor: { left: number; top: number; width: number; height: number };
  container: { width: number; height: number };
  calibrated: boolean;
  canCalibrate: boolean;
  /** The user's own label for this control ('' = automatic). */
  customLabel: string;
  onCustomLabelChange: (label: string) => void;
  onRecalibrate: () => void;
  onResetCalibration: () => void;
  onClose: () => void;
}

export function MIDIControlPopover({
  display,
  liveSource,
  anchor,
  container,
  calibrated,
  canCalibrate,
  customLabel,
  onCustomLabelChange,
  onRecalibrate,
  onResetCalibration,
  onClose,
}: MIDIControlPopoverProps) {
  const { control, targets } = display;
  const live = useMIDIControlLive(liveSource, control);
  const ref = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const rangeControls = useParameterRangeDrafts();
  const learnTarget = useMIDIStore((state) => state.learnTarget);
  const assignTarget = useMIDIControllerStore((state) => state.assignTarget);
  const isArmed = assignTarget?.controlId === control.id;
  const [labelDraft, setLabelDraft] = useState(customLabel);
  const commitLabel = () => {
    if (labelDraft.trim() !== customLabel) onCustomLabelChange(labelDraft);
  };

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const { width, height } = element.getBoundingClientRect();
    const margin = 6;
    const below = anchor.top + anchor.height + margin;
    const top = below + height <= container.height || anchor.top - height - margin < 0
      ? Math.min(below, Math.max(margin, container.height - height - margin))
      : anchor.top - height - margin;
    const left = Math.max(margin, Math.min(anchor.left + anchor.width / 2 - width / 2, container.width - width - margin));
    setPosition({ left, top: Math.max(margin, top) });
  }, [anchor.height, anchor.left, anchor.top, anchor.width, container.height, container.width, targets.length]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const valueText = control.kind === 'button'
    ? (live.pressed ? t('Pressed') : t('Released'))
    : live.value === null ? t('position unknown until it moves') : t('Value {value}', { value: live.value });

  return (
    <div
      ref={ref}
      className="midi-controller-popover"
      style={{ left: position?.left ?? anchor.left, top: position?.top ?? anchor.top, visibility: position ? 'visible' : 'hidden' }}
      onMouseDown={(event) => event.stopPropagation()}
      role="dialog"
      aria-label={control.name}
    >
      <div className="midi-controller-popover-header">
        <div>
          <div className="midi-controller-popover-title">{control.name}</div>
          <div className="midi-controller-popover-sub">
            {formatMIDIControlMessage(control.message)}
            {calibrated ? ` · ${t('custom map')}` : ''}
            {control.message ? ` · ${valueText}` : ''}
          </div>
        </div>
        <button type="button" className="midi-controller-icon-button" onClick={onClose} aria-label={t('Close')}>×</button>
      </div>

      {control.hint && <p className="midi-controller-popover-hint">{control.hint}</p>}

      <div className="midi-controller-popover-targets">
        {targets.length === 0 && <p className="midi-controller-muted">{t('Nothing assigned.')}</p>}
        {targets.map((target) => (
          <div key={`${target.entry.id}-${target.layer ?? ''}`} className="midi-controller-target">
            <div className="midi-controller-target-top">
              <span className="midi-controller-target-label" title={target.label.full}>{target.label.full}</span>
              <span className={`midi-controller-tag midi-controller-tag-${target.entry.scope}`}>
                {target.layer ? `${target.layer} · ` : ''}{SCOPE_LABELS[target.entry.scope] ?? target.entry.scope}
              </span>
              {target.scopeLabel && <span className="midi-controller-tag midi-controller-tag-slot-scope">{target.scopeLabel}</span>}
              <button
                type="button"
                className="midi-controller-button midi-controller-button--quiet"
                onClick={() => clearMIDIMappingEntry(target.entry)}
                title={t('Remove this assignment')}
              >
                {t('Remove')}
              </button>
            </div>
            {target.entry.parameterBinding && (
              <MIDIMappingParameterControls binding={target.entry.parameterBinding} controls={rangeControls} />
            )}
          </div>
        ))}
      </div>

      <label className="midi-controller-popover-label">
        <span>{t('Label')}</span>
        <input
          type="text"
          value={labelDraft}
          maxLength={60}
          placeholder={display.summary?.short ?? t('Own label')}
          onChange={(event) => setLabelDraft(event.target.value)}
          onBlur={commitLabel}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
          title={t('Your own wording for the label under this control; empty = automatic')}
        />
      </label>

      {control.message && (
        <div className="midi-controller-popover-actions">
          {isArmed ? (
            <>
              <p className="midi-controller-popover-hint">
                {t('Right-click a parameter in Properties and choose Learn MIDI (or Assign to selected control). It binds to {control} without touching the controller.', {
                  control: control.name,
                })}
              </p>
              <button type="button" className="midi-controller-button" onClick={cancelMIDIControllerAssign}>{t('Cancel assign')}</button>
            </>
          ) : (
            <button
              type="button"
              className="midi-controller-button midi-controller-button--primary"
              onClick={() => armMIDIControllerAssign({ controlId: control.id, controlName: control.name, message: control.message! })}
              title={learnTarget ? t('Bind the waiting MIDI learn to this control') : t('The next MIDI learn binds to this control')}
            >
              {learnTarget
                ? t('Assign: {target}', {
                  target: describeLearnTargetName(learnTarget),
                })
                : t('Assign…')}
            </button>
          )}
          {canCalibrate && (
            <button type="button" className="midi-controller-button" onClick={onRecalibrate} title={t('Custom presets only: touch the physical control to set what it sends')}>
              {t('Re-learn')}
            </button>
          )}
          {calibrated && (
            <button type="button" className="midi-controller-button midi-controller-button--quiet" onClick={onResetCalibration}>
              {t('Factory message')}
            </button>
          )}
        </div>
      )}
      {!control.message && canCalibrate && (
        <div className="midi-controller-popover-actions">
          <button type="button" className="midi-controller-button" onClick={onRecalibrate}>{t('Re-learn')}</button>
        </div>
      )}
    </div>
  );
}
