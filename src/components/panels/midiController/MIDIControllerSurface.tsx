// The controller picture with what each control drives: the built-in drawing or the user's photo,
// and on top of it per control the live value (knob ring, fader fill, lit button), a flash when
// MIDI arrives, and a short label. Also renders the static assignment plan (variant "plan").
// Live marks subscribe per control (useMIDIControlLive), so moving a knob re-renders only its ring.

import { memo, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type Ref } from 'react';
import type { MIDIMappingSummaryEntry } from '../../../services/midi/midiMappingSummary';
import type { MIDIControlTargetLabel } from '../../../services/midi/controller/midiControllerLabels';
import { shortenMIDILabel } from '../../../services/midi/controller/midiControllerLabels';
import type { MIDIControllerControl, MIDIControllerProfile } from '../../../services/midi/controller/midiControllerProfiles';
import { MIDIControllerDrawing } from './MIDIControllerDrawing';
import {
  describeKnobArc,
  getFaderCapY,
  getKnobAngle,
  getMIDIControlBox,
  getMIDISurfaceViewHeight,
  LABEL_CHAR_WIDTH,
  LABEL_LINE_HEIGHT,
  layoutMIDIControlLabel,
  MIDI_SURFACE_VIEW_WIDTH,
  polarPoint,
  SURFACE_COLORS,
} from './midiControllerGeometry';
import { useMIDIControlLive, type MIDIControllerLiveSource } from './useMIDIControllerLive';

export interface MIDIControlTargetView {
  entry: MIDIMappingSummaryEntry;
  label: MIDIControlTargetLabel;
  /** Alternate message layer of the control (MIDImix: "Solo"). */
  layer?: string;
  /** Scope note, e.g. "Slot B2" for a binding that only fires in that slot. */
  scopeLabel?: string;
}

export interface MIDIControlDisplay {
  control: MIDIControllerControl;
  targets: MIDIControlTargetView[];
  /** What the label on the control says (null: nothing assigned). */
  summary: MIDIControlTargetLabel | null;
}

interface MIDIControllerSurfaceProps {
  profile: MIDIControllerProfile;
  displays: ReadonlyMap<string, MIDIControlDisplay>;
  /** Live values of the shown device (panel only). */
  live?: MIDIControllerLiveSource;
  backgroundUrl?: string | null;
  /** The plan draws the photo itself, behind this SVG: show neither the drawing nor an image. */
  photoBehind?: boolean;
  variant: 'panel' | 'plan';
  selectedControlId?: string | null;
  highlightControlId?: string | null;
  ledsLit?: boolean;
  onControlClick?: (control: MIDIControllerControl, anchor: DOMRect) => void;
  svgRef?: Ref<SVGSVGElement>;
}

interface OverlayProps {
  control: MIDIControllerControl;
  assigned: boolean;
  live?: MIDIControllerLiveSource;
  viewHeight: number;
  drawn: boolean;
  interactive: boolean;
  selected: boolean;
  highlighted: boolean;
  ledOn: boolean;
  title: string;
  onControlClick?: (control: MIDIControllerControl, anchor: DOMRect) => void;
}

const UNKNOWN_FILL = 'rgba(10, 11, 13, 0.78)';
const UNKNOWN_STROKE = '#9aa3b2';

/** "?" on a control whose position has not arrived yet (move it, or press SEND ALL). */
function UnknownMark({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <g pointerEvents="none">
      <circle cx={x} cy={y} r={size * 0.62} fill={UNKNOWN_FILL} stroke={UNKNOWN_STROKE} strokeWidth={2} strokeDasharray="4 4" />
      <text x={x} y={y + size * 0.3} textAnchor="middle" fontSize={size * 0.85} fontWeight={700}
        fontFamily="Inter, 'Segoe UI', Arial, sans-serif" fill={UNKNOWN_STROKE}>?</text>
    </g>
  );
}

interface LiveMarksProps {
  control: MIDIControllerControl;
  source: MIDIControllerLiveSource;
  assigned: boolean;
  viewHeight: number;
  drawn: boolean;
}

/** The moving part of one control: value ring and pointer, fader fill and cap, pressed light, flash. */
const ControlLiveMarks = memo(function ControlLiveMarks({ control, source, assigned, viewHeight, drawn }: LiveMarksProps) {
  const live = useMIDIControlLive(source, control);
  const box = getMIDIControlBox(control, viewHeight);
  const color = assigned ? SURFACE_COLORS.accent : SURFACE_COLORS.idle;
  const hasMessage = Boolean(control.message);

  if (control.kind === 'knob') {
    const radius = box.w / 2;
    const ringRadius = radius * 1.18;
    const known = live.value !== null;
    const angle = known ? getKnobAngle(live.value!) : 0;
    const pointerFrom = polarPoint(box.cx, box.cy, radius * 0.18, angle);
    const pointerTo = polarPoint(box.cx, box.cy, radius * 0.92, angle);
    return (
      <g pointerEvents="none">
        {known && drawn && (
          <line x1={pointerFrom.x} y1={pointerFrom.y} x2={pointerTo.x} y2={pointerTo.y} stroke="#f1f2f4" strokeWidth={6} strokeLinecap="round" />
        )}
        {known && <path d={describeKnobArc(box.cx, box.cy, ringRadius, live.value!)} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round" />}
        {!known && hasMessage && <UnknownMark x={box.cx} y={box.cy} size={radius * 0.9} />}
        {live.flashKey > 0 && (
          <circle key={live.flashKey} className="midi-controller-flash" cx={box.cx} cy={box.cy} r={radius * 1.32} fill="none" stroke="#ffffff" strokeWidth={5} />
        )}
      </g>
    );
  }

  if (control.kind === 'fader') {
    const known = live.value !== null;
    const bottomY = getFaderCapY(control, viewHeight, 0);
    const capY = getFaderCapY(control, viewHeight, live.value ?? 0);
    const middleY = getFaderCapY(control, viewHeight, 63.5);
    const capWidth = box.w * 0.6;
    return (
      <g pointerEvents="none">
        {known && live.value! > 0 && (
          <line x1={box.cx} x2={box.cx} y1={bottomY} y2={capY} stroke={color} strokeWidth={7} strokeLinecap="round" opacity={0.95} />
        )}
        {known && drawn && (
          <g>
            <rect x={box.cx - capWidth / 2} y={capY - 21} width={capWidth} height={42} rx={5} fill="#2a2b30" stroke="#0a0a0b" strokeWidth={2} />
            <line x1={box.cx - capWidth / 2} x2={box.cx + capWidth / 2} y1={capY} y2={capY} stroke="#e6e8ec" strokeWidth={3} />
          </g>
        )}
        {known && !drawn && (
          <line x1={box.cx - box.w * 0.34} x2={box.cx + box.w * 0.34} y1={capY} y2={capY} stroke={color} strokeWidth={4} strokeLinecap="round" />
        )}
        {!known && hasMessage && (
          <g>
            <rect x={box.cx - capWidth / 2} y={middleY - 21} width={capWidth} height={42} rx={5}
              fill={UNKNOWN_FILL} stroke={UNKNOWN_STROKE} strokeWidth={2} strokeDasharray="5 4" />
            <text x={box.cx} y={middleY + 10} textAnchor="middle" fontSize={28} fontWeight={700}
              fontFamily="Inter, 'Segoe UI', Arial, sans-serif" fill={UNKNOWN_STROKE}>?</text>
          </g>
        )}
        {live.flashKey > 0 && (
          <rect key={live.flashKey} className="midi-controller-flash" x={box.cx - box.w / 2} y={box.cy - box.h / 2} width={box.w} height={box.h} rx={8} fill="none" stroke="#ffffff" strokeWidth={4} />
        )}
      </g>
    );
  }

  const x = box.cx - box.w / 2;
  const y = box.cy - box.h / 2;
  return (
    <g pointerEvents="none">
      {live.pressed && <rect x={x} y={y} width={box.w} height={box.h} rx={6} fill={SURFACE_COLORS.pressed} opacity={0.9} />}
      {live.flashKey > 0 && (
        <rect key={live.flashKey} className="midi-controller-flash" x={x - 6} y={y - 6} width={box.w + 12} height={box.h + 12} rx={9} fill="none" stroke="#ffffff" strokeWidth={4} />
      )}
    </g>
  );
});

/** Ring around the selected control (solid) or the control Calibrate waits for (pulsing). */
function selectionStroke(highlighted: boolean) {
  return {
    className: highlighted ? 'midi-controller-highlight' : 'midi-controller-selected',
    fill: 'none',
    stroke: highlighted ? SURFACE_COLORS.led : SURFACE_COLORS.accent,
    strokeWidth: highlighted ? 3 : 4,
  } as const;
}

function ControlOverlay({
  control, assigned, live, viewHeight, drawn, interactive, selected, highlighted, ledOn, title, onControlClick,
}: OverlayProps) {
  const box = getMIDIControlBox(control, viewHeight);
  const handleClick = (event: MouseEvent<SVGElement>) => {
    event.stopPropagation();
    onControlClick?.(control, event.currentTarget.getBoundingClientRect());
  };
  const handleKeyDown = (event: KeyboardEvent<SVGElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onControlClick?.(control, event.currentTarget.getBoundingClientRect());
  };
  const hitProps = interactive ? {
    className: 'midi-controller-hit',
    role: 'button',
    tabIndex: 0,
    'aria-label': title,
    onClick: handleClick,
    onKeyDown: handleKeyDown,
  } : { pointerEvents: 'none' as const };
  const liveMarks = live && <ControlLiveMarks control={control} source={live} assigned={assigned} viewHeight={viewHeight} drawn={drawn} />;
  const ring = selected || highlighted;

  if (control.kind === 'knob') {
    const radius = box.w / 2;
    const track = assigned ? describeKnobArc(box.cx, box.cy, radius * 1.18, 127) : '';
    return (
      <g>
        {track && <path d={track} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth={6} strokeLinecap="round" />}
        {liveMarks}
        {ring && <circle cx={box.cx} cy={box.cy} r={radius * 1.5} {...selectionStroke(highlighted)} />}
        <circle cx={box.cx} cy={box.cy} r={radius * 1.45} fill="transparent" {...hitProps}>
          <title>{title}</title>
        </circle>
      </g>
    );
  }

  if (control.kind === 'fader') {
    return (
      <g>
        {liveMarks}
        {ring && (
          <rect x={box.cx - box.w / 2 - 5} y={box.cy - box.h / 2 - 5} width={box.w + 10} height={box.h + 10} rx={10}
            {...selectionStroke(highlighted)} />
        )}
        <rect x={box.cx - box.w / 2} y={box.cy - box.h / 2} width={box.w} height={box.h} fill="transparent" {...hitProps}>
          <title>{title}</title>
        </rect>
      </g>
    );
  }

  const x = box.cx - box.w / 2;
  const y = box.cy - box.h / 2;
  return (
    <g>
      {ledOn && <rect x={x} y={y} width={box.w} height={box.h} rx={6} fill={SURFACE_COLORS.led} opacity={drawn ? 0.75 : 0.45} />}
      {liveMarks}
      {assigned && !ledOn && <rect x={x - 2} y={y - 2} width={box.w + 4} height={box.h + 4} rx={7} fill="none" stroke={SURFACE_COLORS.accent} strokeWidth={3} />}
      {ring && <rect x={x - 9} y={y - 9} width={box.w + 18} height={box.h + 18} rx={10} {...selectionStroke(highlighted)} />}
      <rect x={x - 8} y={y - 8} width={box.w + 16} height={box.h + 16} fill="transparent" {...hitProps}>
        <title>{title}</title>
      </rect>
    </g>
  );
}

interface LabelProps {
  control: MIDIControllerControl;
  label: MIDIControlTargetLabel;
  viewHeight: number;
  pixelsPerUnit: number;
  slotScoped: boolean;
  variant: 'panel' | 'plan';
}

function ControlLabel({ control, label, viewHeight, pixelsPerUnit, slotScoped, variant }: LabelProps) {
  const layout = layoutMIDIControlLabel(control, pixelsPerUnit, variant === 'plan' ? { preferredFont: 16, maxFont: 16 } : undefined);
  const lines = [shortenMIDILabel(label.title, layout.maxChars)];
  if (layout.maxLines > 1 && label.detail) lines.push(shortenMIDILabel(label.detail, layout.maxChars));
  const longest = Math.max(...lines.map((line) => line.length));
  const width = Math.min(control.label.width * MIDI_SURFACE_VIEW_WIDTH, longest * layout.fontSize * LABEL_CHAR_WIDTH + 12);
  const lineHeight = layout.fontSize * LABEL_LINE_HEIGHT;
  const height = lines.length * lineHeight + 6;
  const cx = control.label.x * MIDI_SURFACE_VIEW_WIDTH;
  const cy = control.label.y * viewHeight;
  return (
    <g pointerEvents="none">
      <rect
        x={cx - width / 2}
        y={cy - height / 2}
        width={width}
        height={height}
        rx={5}
        fill={SURFACE_COLORS.labelBg}
        stroke={slotScoped ? SURFACE_COLORS.slot : 'none'}
        strokeWidth={slotScoped ? 2 : 0}
      />
      {lines.map((line, index) => (
        <text
          key={index}
          x={cx}
          y={cy - height / 2 + 3 + lineHeight * (index + 0.78)}
          textAnchor="middle"
          fontSize={layout.fontSize}
          fontWeight={index === 0 ? 600 : 400}
          fontFamily="Inter, 'Segoe UI', Arial, sans-serif"
          fill={index === 0 ? SURFACE_COLORS.labelTitle : SURFACE_COLORS.labelDetail}
        >
          {line}
        </text>
      ))}
    </g>
  );
}

function useRenderedPixelsPerUnit(aspect: number): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pixelsPerUnit, setPixelsPerUnit] = useState(0.5);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      if (width <= 0 || height <= 0) return;
      const renderedWidth = Math.min(width, height * aspect);
      setPixelsPerUnit(renderedWidth / MIDI_SURFACE_VIEW_WIDTH);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [aspect]);
  return [ref, pixelsPerUnit];
}

export const MIDIControllerSurface = memo(function MIDIControllerSurface({
  profile,
  displays,
  live,
  backgroundUrl,
  photoBehind = false,
  variant,
  selectedControlId,
  highlightControlId,
  ledsLit = false,
  onControlClick,
  svgRef,
}: MIDIControllerSurfaceProps) {
  const viewHeight = getMIDISurfaceViewHeight(profile);
  const [containerRef, measuredPixelsPerUnit] = useRenderedPixelsPerUnit(profile.aspect);
  const pixelsPerUnit = variant === 'plan' ? 2.5 : measuredPixelsPerUnit;
  const drawn = !backgroundUrl && !photoBehind;
  const interactive = variant === 'panel';

  const svg = (
    <svg
      ref={svgRef}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${MIDI_SURFACE_VIEW_WIDTH} ${viewHeight.toFixed(2)}`}
      preserveAspectRatio="xMidYMid meet"
      className="midi-controller-svg"
      role={interactive ? 'group' : 'img'}
      aria-label={`${profile.name} assignments`}
    >
      {backgroundUrl && !photoBehind && (
        <image href={backgroundUrl} x={0} y={0} width={MIDI_SURFACE_VIEW_WIDTH} height={viewHeight} preserveAspectRatio="none" />
      )}
      {drawn && <MIDIControllerDrawing profile={profile} />}
      {profile.controls.map((control) => {
        const display = displays.get(control.id);
        const assigned = Boolean(display?.summary);
        const title = [
          control.name,
          display?.targets.map((target) => target.label.full).join('\n') || 'Not assigned',
          ...(control.hint ? [control.hint] : []),
        ].join('\n');
        return (
          <ControlOverlay
            key={control.id}
            control={control}
            assigned={assigned}
            live={interactive ? live : undefined}
            viewHeight={viewHeight}
            drawn={drawn}
            interactive={interactive}
            selected={interactive && selectedControlId === control.id}
            highlighted={interactive && highlightControlId === control.id}
            ledOn={ledsLit && Boolean(control.led) && assigned}
            title={title}
            onControlClick={onControlClick}
          />
        );
      })}
      {variant === 'plan' && profile.controls.map((control) => {
        const box = getMIDIControlBox(control, viewHeight);
        const y = control.kind === 'fader' ? box.cy - box.h / 2 + 20 : control.kind === 'knob' ? box.cy + 5 : box.cy + 5;
        return (
          <text key={`code-${control.id}`} x={box.cx} y={y} textAnchor="middle" fontSize={13} fontWeight={700}
            fontFamily="Arial, Helvetica, sans-serif" fill={control.kind === 'button' ? '#2a2c31' : '#aeb5c2'}>
            {control.code}
          </text>
        );
      })}
      {profile.controls.map((control) => {
        const display = displays.get(control.id);
        if (!display?.summary) return null;
        return (
          <ControlLabel
            key={`label-${control.id}`}
            control={control}
            label={display.summary}
            viewHeight={viewHeight}
            pixelsPerUnit={pixelsPerUnit}
            slotScoped={display.targets.some((target) => Boolean(target.scopeLabel))}
            variant={variant}
          />
        );
      })}
    </svg>
  );

  if (variant === 'plan') return svg;
  return (
    <div ref={containerRef} className="midi-controller-surface">
      {svg}
    </div>
  );
});
