// Generic controller view: one cell per CC or note the device has sent or a mapping uses, with
// the same live value, flash and label as on a device picture.

import { memo, type KeyboardEvent, type MouseEvent } from 'react';
import { shortenMIDILabel } from '../../../services/midi/controller/midiControllerLabels';
import type { MIDIControllerControl, MIDIControllerProfile } from '../../../services/midi/controller/midiControllerProfiles';
import { describeKnobArc, SURFACE_COLORS } from './midiControllerGeometry';
import type { MIDIControlDisplay } from './MIDIControllerSurface';
import { useMIDIControlLive, type MIDIControllerLiveSource } from './useMIDIControllerLive';

/** The moving gauge of one cell; re-renders only when this control's messages arrive. */
const CellGauge = memo(function CellGauge({ control, source, assigned }: { control: MIDIControllerControl; source: MIDIControllerLiveSource; assigned: boolean }) {
  const live = useMIDIControlLive(source, control);
  const color = assigned ? SURFACE_COLORS.accent : SURFACE_COLORS.idle;
  return (
    <svg viewBox="0 0 40 40" className="midi-controller-cell-gauge" aria-hidden="true">
      {control.kind === 'knob' ? (
        <>
          <path d={describeKnobArc(20, 20, 15, 127)} fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth={4} strokeLinecap="round" />
          {live.value !== null
            ? <path d={describeKnobArc(20, 20, 15, live.value)} fill="none" stroke={color} strokeWidth={4} strokeLinecap="round" />
            : <text x={20} y={25} textAnchor="middle" fontSize={14} fontWeight={700} fill="#9aa3b2">?</text>}
        </>
      ) : (
        <rect x={8} y={12} width={24} height={16} rx={3} fill={live.pressed ? SURFACE_COLORS.pressed : 'rgba(255,255,255,0.12)'} stroke={color} strokeWidth={assigned ? 2 : 1} />
      )}
      {live.flashKey > 0 && <circle key={live.flashKey} className="midi-controller-flash" cx={20} cy={20} r={18} fill="none" stroke="#fff" strokeWidth={2} />}
    </svg>
  );
});

interface MIDIControllerGridProps {
  profile: MIDIControllerProfile;
  displays: ReadonlyMap<string, MIDIControlDisplay>;
  live: MIDIControllerLiveSource;
  selectedControlId: string | null;
  highlightControlId?: string | null;
  onControlClick: (control: MIDIControllerControl, anchor: DOMRect) => void;
}

export function MIDIControllerGrid({
  profile,
  displays,
  live,
  selectedControlId,
  highlightControlId,
  onControlClick,
}: MIDIControllerGridProps) {
  if (profile.controls.length === 0) {
    return (
      <div className="midi-controller-grid-empty">
        Move a knob, fader or button on the controller: every CC and note it sends gets a cell here.
      </div>
    );
  }

  const open = (control: MIDIControllerControl, event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>) => {
    onControlClick(control, event.currentTarget.getBoundingClientRect());
  };

  return (
    <div className="midi-controller-grid">
      {profile.controls.map((control) => {
        const display = displays.get(control.id);
        const assigned = Boolean(display?.summary);
        const className = [
          'midi-controller-cell',
          assigned ? 'is-assigned' : 'is-empty',
          selectedControlId === control.id ? 'is-selected' : '',
          highlightControlId === control.id ? 'is-highlighted' : '',
        ].filter(Boolean).join(' ');
        return (
          <div
            key={control.id}
            className={className}
            role="button"
            tabIndex={0}
            title={[control.name, ...(display?.targets.map((target) => target.label.full) ?? ['Not assigned'])].join('\n')}
            onClick={(event) => open(control, event)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                open(control, event);
              }
            }}
          >
            <CellGauge control={control} source={live} assigned={assigned} />
            <div className="midi-controller-cell-text">
              <span className="midi-controller-cell-code">{control.name}</span>
              {display?.summary ? (
                <>
                  <span className="midi-controller-cell-title">{shortenMIDILabel(display.summary.title, 22)}</span>
                  {display.summary.detail && <span className="midi-controller-cell-detail">{shortenMIDILabel(display.summary.detail, 22)}</span>}
                </>
              ) : (
                <span className="midi-controller-cell-detail">—</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
