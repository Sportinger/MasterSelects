// Short labels for what a controller control drives, for the MIDI Controller panel and its
// assignment plan: "Blur Amount" over "Clip 3" instead of the full mapping text.

import type { MIDIMappingSummaryEntry } from '../midiMappingSummary';
import { parseMIDILiveEffectProperty } from '../midiLiveValues';

export interface MIDILabelClipInfo {
  name: string;
  effects?: ReadonlyArray<{ id: string; name: string }>;
}

export type MIDILabelClipResolver = (clipId: string) => MIDILabelClipInfo | undefined;

export interface MIDIControlTargetLabel {
  /** What is driven: the parameter, the transport action, the slot. */
  title: string;
  /** Where: clip, marker or composition name. */
  detail: string | null;
  /** Everything, for tooltips, popover and the plan legend. */
  full: string;
}

const MEDIA_EXTENSION_PATTERN = /\.(?:mov|mp4|m4v|mkv|webm|avi|mxf|mts|m2ts|wav|mp3|aac|flac|ogg|m4a|aif|aiff|png|jpe?g|webp|gif|tiff?|exr|heic|ply|splat|glb|gltf|obj|fbx|usdz?)$/iu;

/** A clip name without its media file extension ("IMG_0042.MOV" -> "IMG_0042"). */
export function stripMediaExtension(name: string): string {
  const trimmed = name.trim();
  const stripped = trimmed.replace(MEDIA_EXTENSION_PATTERN, '');
  return stripped.length > 0 ? stripped : trimmed;
}

const WORD_ABBREVIATIONS: Record<string, string> = {
  amount: 'Amt',
  anchor: 'Anch',
  brightness: 'Bright',
  composition: 'Comp',
  contrast: 'Contr',
  distance: 'Dist',
  distortion: 'Dist',
  exposure: 'Expo',
  feedback: 'Fdbk',
  frequency: 'Freq',
  intensity: 'Int',
  marker: 'Mkr',
  opacity: 'Opac',
  position: 'Pos',
  radius: 'Rad',
  rotation: 'Rot',
  saturation: 'Sat',
  scale: 'Scl',
  smoothness: 'Smooth',
  softness: 'Soft',
  strength: 'Str',
  temperature: 'Temp',
  threshold: 'Thresh',
  transparency: 'Transp',
  velocity: 'Vel',
  volume: 'Vol',
};

function abbreviateWords(text: string): string {
  return text.replace(/[A-Za-z]{5,}/gu, (word) => {
    const abbreviation = WORD_ABBREVIATIONS[word.toLowerCase()];
    if (!abbreviation) return word;
    return word === word.toUpperCase() ? abbreviation.toUpperCase() : abbreviation;
  });
}

/**
 * Fit a label into `maxChars`: first known words are abbreviated ("Position X" -> "Pos X"), then
 * the text is cut with an ellipsis.
 */
export function shortenMIDILabel(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/gu, ' ').trim();
  const limit = Math.max(1, Math.floor(maxChars));
  if (clean.length <= limit) return clean;
  const abbreviated = abbreviateWords(clean);
  if (abbreviated.length <= limit) return abbreviated;
  if (limit <= 1) return '…';
  return `${abbreviated.slice(0, limit - 1).trimEnd()}…`;
}

const MARKER_ACTION_TITLES: Record<string, string> = {
  playFromMarker: 'Play from',
  jumpToMarker: 'Jump to',
  jumpToMarkerAndStop: 'Jump + stop',
};

function splitLabelPath(label: string): string[] {
  return label.split(' / ').map((part) => part.trim()).filter(Boolean);
}

function describeParameterTarget(entry: MIDIMappingSummaryEntry, resolveClip: MIDILabelClipResolver): MIDIControlTargetLabel {
  const binding = entry.parameterBinding;
  const target = entry.parameterTarget ?? binding;
  const label = (target?.label ?? entry.targetLabel ?? '').trim();
  const clip = target?.clipId ? resolveClip(target.clipId) : undefined;
  const parts = splitLabelPath(label);
  const clipName = clip?.name?.trim();

  // Labels are "<clip> / <parameter>" for transform-like targets and just "<parameter>" for effect
  // parameters; the clip name is read live (the clip may have been renamed since learning).
  let parameter = parts.length > 0 ? parts[parts.length - 1] : label;
  let detail = clipName ? stripMediaExtension(clipName) : null;
  if (!detail && parts.length > 1) detail = stripMediaExtension(parts.slice(0, -1).join(' / '));
  if (clipName && label.startsWith(`${clipName} / `)) parameter = label.slice(clipName.length + 3).trim();

  const effectTarget = target?.property ? parseMIDILiveEffectProperty(target.property) : null;
  const effectName = effectTarget
    ? clip?.effects?.find((effect) => effect.id === effectTarget.effectId)?.name?.trim()
    : undefined;
  const linkedCount = target?.properties?.length ?? 1;
  let title = effectName && !parameter.toLowerCase().includes(effectName.toLowerCase())
    ? `${effectName} ${parameter}`
    : parameter;
  if (!title) title = target?.property ?? 'Parameter';
  if (linkedCount > 1) title = `${title} ×${linkedCount}`;

  const fullParts = [detail, effectName && !title.startsWith(effectName) ? effectName : null, title].filter(Boolean);
  return { title, detail, full: fullParts.join(' / ') };
}

/** Title, detail and full text of one mapping (transport, marker, slot or parameter). */
export function describeMIDIMappingTarget(
  entry: MIDIMappingSummaryEntry,
  resolveClip: MIDILabelClipResolver,
): MIDIControlTargetLabel {
  switch (entry.scope) {
    case 'transport': {
      const title = entry.action === 'playPause' ? 'Play/Pause' : 'Stop';
      return { title, detail: 'Transport', full: `Transport / ${entry.actionLabel}` };
    }
    case 'marker': {
      const title = MARKER_ACTION_TITLES[entry.action] ?? entry.actionLabel;
      const markerName = entry.targetLabel.replace(/ at \d{2}:\d{2}(?::\d{2})?$/u, '').trim() || 'Marker';
      return { title, detail: markerName, full: `${entry.actionLabel} / ${entry.targetLabel}` };
    }
    case 'slot': {
      const [slotLabel, ...rest] = entry.targetLabel.split(' - ');
      const compositionName = rest.join(' - ').trim();
      return {
        title: `Slot ${slotLabel.trim()}`,
        detail: compositionName || null,
        full: `Trigger slot ${entry.targetLabel}`,
      };
    }
    default:
      return describeParameterTarget(entry, resolveClip);
  }
}

/** The label lines a control shows for all of its targets: the first target plus "+N more". */
export function summarizeMIDIControlTargets(labels: readonly MIDIControlTargetLabel[]): MIDIControlTargetLabel | null {
  if (labels.length === 0) return null;
  const [first] = labels;
  if (labels.length === 1) return first;
  return {
    title: `${first.title} +${labels.length - 1}`,
    detail: first.detail,
    full: labels.map((label) => label.full).join('\n'),
  };
}
