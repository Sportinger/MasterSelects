// The controller picture with what each control drives: the built-in drawing or the user's photo,
// and on top of it per control the live value (knob ring, fader fill, lit button), a glow while
// MIDI arrives, and a short label. Also renders the static assignment plan (variant "plan").
// Live marks subscribe per control (useMIDIControlLive), so moving a knob re-renders only its ring.
// Soft takeover: a knob or fader whose binding still waits for pickup shows where the parameter
// sits (a dashed needle or cap) and which way to move (an arc or an arrow); its label is dimmed.

import { memo, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type Ref } from 'react';
import type { MIDIMappingSummaryEntry } from '../../../services/midi/midiMappingSummary';
import { isMIDIPickupBinding } from '../../../services/midi/midiSlotScope';
import type { MIDIParameterBinding } from '../../../types/midi';
import type { MIDIControlTargetLabel } from '../../../services/midi/controller/midiControllerLabels';
import { wrapMIDILabel } from '../../../services/midi/controller/midiControllerLabels';
import type { MIDIControllerControl, MIDIControllerProfile } from '../../../services/midi/controller/midiControllerProfiles';
import { MIDIControllerDrawing } from './MIDIControllerDrawing';
import {
  describeKnobArc,
  describeKnobTurn,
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
import { useMIDIControlGlow, useMIDIControlLive, type MIDIControllerLiveSource } from './useMIDIControllerLive';
import { describeMIDIPickupHint, useMIDIPickupPending, useMIDIPickupViews } from './useMIDIControllerPickup';
import { t } from '../../../i18n';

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
  /** Control of the mapping card under the pointer (MIDI Mapping panel). */
  linkedControlId?: string | null;
  /** The user's own label wording per control id. */
  customLabels?: Readonly<Record<string, string>>;
  /** Button lights as on the device (control id -> lit). */
  ledStates?: ReadonlyMap<string, boolean>;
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
  linked: boolean;
  highlighted: boolean;
  ledOn: boolean;
  title: string;
  /** Bindings of the control with pickup (soft takeover), panel only. */
  pickupBindings?: readonly MIDIParameterBinding[];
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

/** The moving part of one control: value ring and pointer, fader fill and cap, pressed light. */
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
      </g>
    );
  }

  const x = box.cx - box.w / 2;
  const y = box.cy - box.h / 2;
  return (
    <g pointerEvents="none">
      {live.pressed && <rect x={x} y={y} width={box.w} height={box.h} rx={6} fill={SURFACE_COLORS.pressed} opacity={0.9} />}
    </g>
  );
});

interface PickupMarksProps {
  control: MIDIControllerControl;
  source: MIDIControllerLiveSource;
  bindings: readonly MIDIParameterBinding[];
  viewHeight: number;
}

const PICKUP_GHOST_FILL = 'rgba(255, 181, 71, 0.16)';

/**
 * Where a control has to go before it takes over: a dashed needle (knob) or cap (fader) at the
 * parameter's value, and an arc or arrow from the physical position to the nearest target. Only
 * the target while the position is unknown. Nothing once every binding has picked up.
 */
const ControlPickupMarks = memo(function ControlPickupMarks({ control, source, bindings, viewHeight }: PickupMarksProps) {
  const views = useMIDIPickupViews(bindings);
  const live = useMIDIControlLive(source, control);
  const pending = views.filter((view) => !view.pickedUp && view.target !== null);
  if (pending.length === 0) return null;
  const box = getMIDIControlBox(control, viewHeight);
  const position = live.value;
  const nearest = position === null ? null : pending.reduce((best, view) =>
    (Math.abs(view.target! * 127 - position) < Math.abs(best.target! * 127 - position) ? view : best));

  if (control.kind === 'knob') {
    const radius = box.w / 2;
    const turn = nearest && position !== null ? describeKnobTurn(box.cx, box.cy, radius * 1.42, position, nearest.target! * 127) : null;
    return (
      <g pointerEvents="none" className="midi-controller-pickup">
        {pending.map((view) => {
          const angle = getKnobAngle(view.target! * 127);
          const from = polarPoint(box.cx, box.cy, radius * 0.3, angle);
          const to = polarPoint(box.cx, box.cy, radius * 1.3, angle);
          const dot = polarPoint(box.cx, box.cy, radius * 1.18, angle);
          return (
            <g key={view.bindingId}>
              <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="#0a0a0b" strokeWidth={7} strokeLinecap="round" opacity={0.55} />
              <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={SURFACE_COLORS.pickup} strokeWidth={4} strokeLinecap="round" strokeDasharray="5 4" />
              <circle cx={dot.x} cy={dot.y} r={5.5} fill={SURFACE_COLORS.pickup} stroke="#0a0a0b" strokeWidth={1.5} />
            </g>
          );
        })}
        {turn && (
          <g>
            <path d={turn.arc} fill="none" stroke={SURFACE_COLORS.pickup} strokeWidth={4.5} strokeLinecap="round" opacity={0.9} />
            <polygon points={turn.head} fill={SURFACE_COLORS.pickup} />
          </g>
        )}
      </g>
    );
  }

  const capWidth = box.w * 0.6;
  const arrowX = box.cx + capWidth / 2 + 10;
  const capY = position === null ? null : getFaderCapY(control, viewHeight, position);
  const nearestY = nearest ? getFaderCapY(control, viewHeight, nearest.target! * 127) : null;
  const arrow = capY !== null && nearestY !== null && Math.abs(nearestY - capY) > 8 ? { from: capY, to: nearestY, dir: Math.sign(nearestY - capY) } : null;
  return (
    <g pointerEvents="none" className="midi-controller-pickup">
      {pending.map((view) => {
        const y = getFaderCapY(control, viewHeight, view.target! * 127);
        return (
          <g key={view.bindingId}>
            <rect x={box.cx - capWidth / 2} y={y - 21} width={capWidth} height={42} rx={5}
              fill={PICKUP_GHOST_FILL} stroke={SURFACE_COLORS.pickup} strokeWidth={2.5} strokeDasharray="6 4" />
            <line x1={box.cx - capWidth / 2} x2={box.cx + capWidth / 2} y1={y} y2={y} stroke={SURFACE_COLORS.pickup} strokeWidth={3} />
          </g>
        );
      })}
      {arrow && (
        <g>
          <line x1={arrowX} x2={arrowX} y1={arrow.from} y2={arrow.to - arrow.dir * 10} stroke={SURFACE_COLORS.pickup} strokeWidth={4.5} strokeLinecap="round" />
          <polygon
            points={`${arrowX} ${arrow.to} ${arrowX - 7} ${arrow.to - arrow.dir * 13} ${arrowX + 7} ${arrow.to - arrow.dir * 13}`}
            fill={SURFACE_COLORS.pickup}
          />
        </g>
      )}
    </g>
  );
});

interface ControlTitleProps {
  title: string;
  control: MIDIControllerControl;
  source?: MIDIControllerLiveSource;
  bindings?: readonly MIDIParameterBinding[];
}

/** Tooltip of a control; with pending pickups it also says where to move it. */
function ControlTitle({ title, control, source, bindings }: ControlTitleProps) {
  if (!source || !bindings) return <title>{title}</title>;
  return <PickupTitle title={title} control={control} source={source} bindings={bindings} />;
}

function PickupTitle({ title, control, source, bindings }: Required<ControlTitleProps>) {
  const views = useMIDIPickupViews(bindings);
  const live = useMIDIControlLive(source, control);
  const hint = describeMIDIPickupHint(control.kind, views, bindings, live.value);
  return <title>{hint ? `${title}\n${hint}` : title}</title>;
}

const GLOW_SOFT = 'rgba(140, 220, 255, 0.35)';
const GLOW_CORE = '#e8f7ff';

/** Activity glow: its opacity is written by the live source's frame loop, never by React. */
function ControlGlow({ control, source, viewHeight }: { control: MIDIControllerControl; source: MIDIControllerLiveSource; viewHeight: number }) {
  const glowRef = useMIDIControlGlow<SVGGElement>(source, control);
  const box = getMIDIControlBox(control, viewHeight);
  if (control.kind === 'knob') {
    const r = (box.w / 2) * 1.34;
    return (
      <g ref={glowRef} pointerEvents="none">
        <circle cx={box.cx} cy={box.cy} r={r} fill="none" stroke={GLOW_SOFT} strokeWidth={14} />
        <circle cx={box.cx} cy={box.cy} r={r} fill="none" stroke={GLOW_CORE} strokeWidth={3.5} />
      </g>
    );
  }
  const pad = control.kind === 'fader' ? 0 : 6;
  const shape = { x: box.cx - box.w / 2 - pad, y: box.cy - box.h / 2 - pad, width: box.w + pad * 2, height: box.h + pad * 2, rx: control.kind === 'fader' ? 8 : 9 };
  return (
    <g ref={glowRef} pointerEvents="none">
      <rect {...shape} fill="none" stroke={GLOW_SOFT} strokeWidth={12} />
      <rect {...shape} fill="none" stroke={GLOW_CORE} strokeWidth={3} />
    </g>
  );
}

/** Ring around the selected control (solid) or the control Calibrate waits for (pulsing). */
function selectionStroke(highlighted: boolean, linked: boolean) {
  return {
    className: highlighted ? 'midi-controller-highlight' : 'midi-controller-selected',
    fill: linked && !highlighted ? 'rgba(76, 194, 255, 0.16)' : 'none',
    stroke: highlighted ? SURFACE_COLORS.led : linked ? '#ffffff' : SURFACE_COLORS.accent,
    strokeWidth: highlighted ? 3 : linked ? 5 : 4,
  } as const;
}

function ControlOverlay({
  control, assigned, live, viewHeight, drawn, interactive, selected, highlighted, linked, ledOn, title, pickupBindings, onControlClick,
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
    'data-control-id': control.id,
    role: 'button',
    tabIndex: 0,
    'aria-label': title,
    onClick: handleClick,
    onKeyDown: handleKeyDown,
  } : { pointerEvents: 'none' as const };
  const liveMarks = live && (
    <>
      <ControlLiveMarks control={control} source={live} assigned={assigned} viewHeight={viewHeight} drawn={drawn} />
      <ControlGlow control={control} source={live} viewHeight={viewHeight} />
      {pickupBindings && control.kind !== 'button' && (
        <ControlPickupMarks control={control} source={live} bindings={pickupBindings} viewHeight={viewHeight} />
      )}
    </>
  );
  const ring = selected || highlighted || linked;
  const hitTitle = <ControlTitle title={title} control={control} source={live} bindings={pickupBindings} />;

  if (control.kind === 'knob') {
    const radius = box.w / 2;
    const track = assigned ? describeKnobArc(box.cx, box.cy, radius * 1.18, 127) : '';
    return (
      <g>
        {track && <path d={track} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth={6} strokeLinecap="round" />}
        {liveMarks}
        {ring && <circle cx={box.cx} cy={box.cy} r={radius * 1.5} {...selectionStroke(highlighted, linked)} />}
        <circle cx={box.cx} cy={box.cy} r={radius * 1.45} fill="transparent" {...hitProps}>
          {hitTitle}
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
            {...selectionStroke(highlighted, linked)} />
        )}
        <rect x={box.cx - box.w / 2} y={box.cy - box.h / 2} width={box.w} height={box.h} fill="transparent" {...hitProps}>
          {hitTitle}
        </rect>
      </g>
    );
  }

  const x = box.cx - box.w / 2;
  const y = box.cy - box.h / 2;
  return (
    <g>
      {ledOn && (
        <rect x={x} y={y} width={box.w} height={box.h} rx={6}
          fill={control.led === 'red' ? SURFACE_COLORS.ledRed : SURFACE_COLORS.ledYellow} opacity={drawn ? 0.9 : 0.6} />
      )}
      {liveMarks}
      {assigned && !ledOn && <rect x={x - 2} y={y - 2} width={box.w + 4} height={box.h + 4} rx={7} fill="none" stroke={SURFACE_COLORS.accent} strokeWidth={3} />}
      {ring && <rect x={x - 9} y={y - 9} width={box.w + 18} height={box.h + 18} rx={10} {...selectionStroke(highlighted, linked)} />}
      <rect x={x - 8} y={y - 8} width={box.w + 16} height={box.h + 16} fill="transparent" {...hitProps}>
        <title>{title}</title>
      </rect>
    </g>
  );
}

interface LabelProps {
  control: MIDIControllerControl;
  /** The label text: the user's own wording or the short form of the first target (+N). */
  text: string;
  /** Full text of every target, for the tooltip. */
  tooltip: string;
  viewHeight: number;
  pixelsPerUnit: number;
  slotScoped: boolean;
  custom: boolean;
  variant: 'panel' | 'plan';
  /** Pickup bindings of the control: the label is dimmed until they have picked up. */
  pickupBindings?: readonly MIDIParameterBinding[];
}

function ControlLabel({ control, text, tooltip, viewHeight, pixelsPerUnit, slotScoped, custom, variant, pickupBindings }: LabelProps) {
  const waiting = useMIDIPickupPending(pickupBindings);
  const layout = layoutMIDIControlLabel(control, pixelsPerUnit, viewHeight, variant === 'plan' ? { preferredFont: 17, maxFont: 17 } : undefined);
  const lines = wrapMIDILabel(text, layout.maxChars, layout.maxLines);
  if (lines.length === 0) return null;
  const longest = Math.max(...lines.map((line) => line.length));
  const width = Math.min(control.label.width * MIDI_SURFACE_VIEW_WIDTH, longest * layout.fontSize * LABEL_CHAR_WIDTH + 12);
  const lineHeight = layout.fontSize * LABEL_LINE_HEIGHT;
  const height = lines.length * lineHeight + 6;
  const cx = control.label.x * MIDI_SURFACE_VIEW_WIDTH;
  const top = control.label.y * viewHeight;
  return (
    <g pointerEvents="none" opacity={waiting ? 0.42 : undefined}>
      <title>{tooltip}</title>
      <rect
        x={cx - width / 2}
        y={top}
        width={width}
        height={height}
        rx={5}
        fill={SURFACE_COLORS.labelBg}
        stroke={slotScoped ? SURFACE_COLORS.slot : custom ? SURFACE_COLORS.labelDetail : 'none'}
        strokeWidth={slotScoped || custom ? 2 : 0}
        strokeDasharray={custom && !slotScoped ? '4 3' : undefined}
      />
      {lines.map((line, index) => (
        <text
          key={index}
          x={cx}
          y={top + 3 + lineHeight * (index + 0.78)}
          textAnchor="middle"
          fontSize={layout.fontSize}
          fontWeight={600}
          fontFamily="Inter, 'Segoe UI', Arial, sans-serif"
          fill={SURFACE_COLORS.labelTitle}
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
  linkedControlId,
  customLabels,
  ledStates,
  onControlClick,
  svgRef,
}: MIDIControllerSurfaceProps) {
  const viewHeight = getMIDISurfaceViewHeight(profile);
  const [containerRef, measuredPixelsPerUnit] = useRenderedPixelsPerUnit(profile.aspect);
  const pixelsPerUnit = variant === 'plan' ? 2.5 : measuredPixelsPerUnit;
  const drawn = !backgroundUrl && !photoBehind;
  const interactive = variant === 'panel';
  // Bindings with pickup per control (panel only; the printed plan shows no live state).
  const pickupByControl = useMemo(() => {
    const byControl = new Map<string, readonly MIDIParameterBinding[]>();
    if (!interactive) return byControl;
    for (const [controlId, display] of displays) {
      const bindings = display.targets.flatMap((target) => {
        const binding = target.entry.parameterBinding;
        return binding && !target.layer && isMIDIPickupBinding(binding) ? [binding] : [];
      });
      if (bindings.length > 0) byControl.set(controlId, bindings);
    }
    return byControl;
  }, [displays, interactive]);

  const svg = (
    <svg
      ref={svgRef}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${MIDI_SURFACE_VIEW_WIDTH} ${viewHeight.toFixed(2)}`}
      preserveAspectRatio="xMidYMid meet"
      className="midi-controller-svg"
      role={interactive ? 'group' : 'img'}
      aria-label={t('{name} assignments', { name: profile.name })}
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
          display?.targets.map((target) => target.label.full).join('\n') || t('Not assigned'),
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
            linked={interactive && linkedControlId === control.id}
            ledOn={Boolean(control.led) && Boolean(ledStates?.get(control.id))}
            title={title}
            pickupBindings={pickupByControl.get(control.id)}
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
        const custom = customLabels?.[control.id];
        if (!display?.summary && !custom) return null;
        const targetsText = display?.targets.map((target) => `${target.layer ? `${target.layer}: ` : ''}${target.label.full}`).join('\n') ?? '';
        return (
          <ControlLabel
            key={`label-${control.id}`}
            control={control}
            text={custom ?? display?.summary?.short ?? ''}
            tooltip={[control.name, targetsText || t('Not assigned')].join('\n')}
            viewHeight={viewHeight}
            pixelsPerUnit={pixelsPerUnit}
            slotScoped={Boolean(display?.targets.some((target) => Boolean(target.scopeLabel)))}
            custom={Boolean(custom)}
            variant={variant}
            pickupBindings={pickupByControl.get(control.id)}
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
