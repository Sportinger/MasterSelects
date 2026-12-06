// Built-in vector drawing of a controller, generated from its profile geometry: body, knobs with
// their dot rings, buttons with printed captions and fader faceplates. Live parts (knob pointers,
// fader caps, lit buttons) are drawn by the surface on top. Literal colours, no CSS variables:
// the assignment plan renders this SVG outside the document.

import { memo } from 'react';
import {
  MIDIMIX_PROFILE_ID,
  type MIDIControllerControl,
  type MIDIControllerProfile,
} from '../../../services/midi/controller/midiControllerProfiles';
import {
  getMIDIControlBox,
  getMIDISurfaceViewHeight,
  KNOB_SWEEP_DEGREES,
  MIDI_SURFACE_VIEW_WIDTH,
  polarPoint,
} from './midiControllerGeometry';

const BODY_FILL = '#1d1e22';
const BODY_EDGE = '#3b3d44';
const CAPTION_FILL = '#c4c8d0';
const DOT_FILL = '#d8dbe2';
const BUTTON_FILL = '#d5d9df';
const FADER_PLATE = '#131417';
const FADER_SLOT = '#050506';

function KnobBase({ control, viewHeight }: { control: MIDIControllerControl; viewHeight: number }) {
  const box = getMIDIControlBox(control, viewHeight);
  const radius = box.w / 2;
  const dots = Array.from({ length: 11 }, (_, index) => {
    const angle = -KNOB_SWEEP_DEGREES / 2 + (KNOB_SWEEP_DEGREES / 10) * index;
    return polarPoint(box.cx, box.cy, radius * 1.36, angle);
  });
  return (
    <g>
      {dots.map((dot, index) => (
        <circle key={index} cx={dot.x} cy={dot.y} r={2.6} fill={DOT_FILL} opacity={0.75} />
      ))}
      <circle cx={box.cx} cy={box.cy} r={radius} fill="url(#midi-controller-knob)" stroke="#000" strokeWidth={2} />
      <circle cx={box.cx} cy={box.cy} r={radius * 0.62} fill="#202125" stroke="#34363c" strokeWidth={1.5} />
    </g>
  );
}

function ButtonBase({ control, viewHeight }: { control: MIDIControllerControl; viewHeight: number }) {
  const box = getMIDIControlBox(control, viewHeight);
  return (
    <g>
      {control.caption && (
        <text
          x={box.cx}
          y={box.cy - box.h / 2 - 7}
          textAnchor="middle"
          fontSize={13}
          fontWeight={700}
          fontFamily="Arial, Helvetica, sans-serif"
          fill={CAPTION_FILL}
        >
          {control.caption}
        </text>
      )}
      <rect
        x={box.cx - box.w / 2}
        y={box.cy - box.h / 2}
        width={box.w}
        height={box.h}
        rx={6}
        fill={BUTTON_FILL}
        stroke="#8d939c"
        strokeWidth={1.2}
      />
    </g>
  );
}

function FaderBase({ control, viewHeight }: { control: MIDIControllerControl; viewHeight: number }) {
  const box = getMIDIControlBox(control, viewHeight);
  const travel = control.travel ?? { top: control.y - control.h / 3, bottom: control.y + control.h / 3 };
  const slotTop = travel.top * viewHeight - 18;
  const slotBottom = travel.bottom * viewHeight + 18;
  const ticks = Array.from({ length: 11 }, (_, index) => slotTop + 18 + ((slotBottom - slotTop - 36) / 10) * index);
  return (
    <g>
      <rect
        x={box.cx - box.w / 2}
        y={box.cy - box.h / 2}
        width={box.w}
        height={box.h}
        rx={8}
        fill={FADER_PLATE}
        stroke="#2d2f35"
        strokeWidth={2}
      />
      {ticks.map((y, index) => (
        <line key={index} x1={box.cx - 24} x2={box.cx - 15} y1={y} y2={y} stroke="#4a4d55" strokeWidth={1.4} />
      ))}
      <rect x={box.cx - 5} y={slotTop} width={10} height={slotBottom - slotTop} rx={4} fill={FADER_SLOT} />
    </g>
  );
}

function MIDImixDecorations({ profile, viewHeight }: { profile: MIDIControllerProfile; viewHeight: number }) {
  const mutes = profile.controls.filter((control) => control.id.startsWith('mute-'));
  const solo = profile.controls.find((control) => control.id === 'solo');
  if (mutes.length === 0 || !solo) return null;
  const first = getMIDIControlBox(mutes[0], viewHeight);
  const last = getMIDIControlBox(solo, viewHeight);
  return (
    <g stroke="#8a8f98" strokeWidth={1.4}>
      <line x1={first.cx} x2={last.cx} y1={first.cy - 3} y2={last.cy - 3} />
      <line x1={first.cx} x2={last.cx} y1={first.cy + 3} y2={last.cy + 3} />
    </g>
  );
}

export const MIDIControllerDrawing = memo(function MIDIControllerDrawing({ profile }: { profile: MIDIControllerProfile }) {
  const viewHeight = getMIDISurfaceViewHeight(profile);
  const title = profile.id === MIDIMIX_PROFILE_ID ? 'MIDIMIX' : profile.name.toUpperCase();
  return (
    <g className="midi-controller-drawing">
      <defs>
        <linearGradient id="midi-controller-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#25262b" />
          <stop offset="1" stopColor={BODY_FILL} />
        </linearGradient>
        <radialGradient id="midi-controller-knob" cx="0.4" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#3c3d42" />
          <stop offset="1" stopColor="#0c0c0e" />
        </radialGradient>
      </defs>
      <rect
        x={3}
        y={3}
        width={MIDI_SURFACE_VIEW_WIDTH - 6}
        height={viewHeight - 6}
        rx={26}
        fill="url(#midi-controller-body)"
        stroke={BODY_EDGE}
        strokeWidth={4}
      />
      <text
        x={MIDI_SURFACE_VIEW_WIDTH * 0.925}
        y={viewHeight * 0.062}
        textAnchor="end"
        fontSize={38}
        fontWeight={700}
        letterSpacing={2}
        fontFamily="Arial, Helvetica, sans-serif"
        fill="#c9ccd4"
      >
        {title}
      </text>
      {profile.id === MIDIMIX_PROFILE_ID && <MIDImixDecorations profile={profile} viewHeight={viewHeight} />}
      {profile.controls.map((control) => {
        if (control.kind === 'knob') return <KnobBase key={control.id} control={control} viewHeight={viewHeight} />;
        if (control.kind === 'fader') return <FaderBase key={control.id} control={control} viewHeight={viewHeight} />;
        return <ButtonBase key={control.id} control={control} viewHeight={viewHeight} />;
      })}
    </g>
  );
});
