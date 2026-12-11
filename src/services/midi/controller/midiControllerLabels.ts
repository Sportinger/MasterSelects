// Short labels for what a controller control drives, for the MIDI Controller panel and its
// assignment plan: "Blur Amount" over "Clip 3" instead of the full mapping text.

import type { MIDIMappingSummaryEntry } from '../midiMappingSummary';
import { parseMIDILiveEffectProperty } from '../midiLiveValues';
import { t, msg } from '../../../i18n';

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
  /** One compact line for the label under the control: clip, then parameter ("T2 Sync"). */
  short: string;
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

/** Words that rarely tell parameters apart; dropped from short labels when others remain. */
const FILLER_WORDS = new Set(['amount', 'level', 'instability', 'error', 'strength', 'intensity', 'value']);

/**
 * The compact form of a parameter name for the label under a control: filler words go
 * ("Sync Instability" -> "Sync"), an acronym joins its noun ("PAL Phase Error" -> "PAL-Phase").
 */
export function compactMIDIParameterName(parameter: string): string {
  const words = parameter.replace(/\s+/gu, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return '';
  const kept = words.filter((word) => !FILLER_WORDS.has(word.toLowerCase()));
  const result = kept.length > 0 ? kept : words;
  if (result.length === 2 && /^[A-Z0-9]{2,4}$/u.test(result[0]) && /^[A-Za-z]/u.test(result[1])) {
    return `${result[0]}-${result[1]}`;
  }
  return result.join(' ');
}

/** Short label text: "<clip> <parameter>", or just one of them. */
function joinShortLabel(clip: string | null, parameter: string): string {
  return [clip, parameter].filter((part) => part && part.trim()).join(' ').trim();
}

const MARKER_ACTION_TITLES: Record<string, string> = {
  playFromMarker: msg('Play from'),
  jumpToMarker: msg('Jump to'),
  jumpToMarkerAndStop: msg('Jump + stop'),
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
  if (!title) title = target?.property ?? t('Parameter');
  if (linkedCount > 1) title = `${title} ×${linkedCount}`;

  const fullParts = [detail, effectName && !title.startsWith(effectName) ? effectName : null, title].filter(Boolean);
  // A bare "Amount" says little: then the effect name leads ("Blur Amount" -> "Blur").
  const onlyFiller = parameter.split(/\s+/u).filter(Boolean).every((word) => FILLER_WORDS.has(word.toLowerCase()));
  let shortParameter = compactMIDIParameterName(onlyFiller && effectName ? `${effectName} ${parameter}` : parameter || title);
  if (linkedCount > 1) shortParameter = `${shortParameter} ×${linkedCount}`;
  return { title, detail, full: fullParts.join(' / '), short: joinShortLabel(detail, shortParameter) };
}

/** Title, detail and full text of one mapping (transport, marker, slot or parameter). */
export function describeMIDIMappingTarget(
  entry: MIDIMappingSummaryEntry,
  resolveClip: MIDILabelClipResolver,
): MIDIControlTargetLabel {
  switch (entry.scope) {
    case 'transport': {
      const title = entry.action === 'playPause' ? t('Play/Pause') : t('Stop');
      const transport = t('Transport');
      return { title, detail: transport, full: `${transport} / ${entry.actionLabel}`, short: title };
    }
    case 'marker': {
      const markerTitle = MARKER_ACTION_TITLES[entry.action];
      const title = markerTitle ? t(markerTitle) : entry.actionLabel;
      const markerName = entry.targetName?.trim()
        || entry.targetLabel.replace(/ at \d{2}:\d{2}(?::\d{2})?$/u, '').trim() || t('Marker');
      return { title, detail: markerName, full: `${entry.actionLabel} / ${entry.targetLabel}`, short: `${title} ${markerName}` };
    }
    case 'slot': {
      const [slotLabel, ...rest] = entry.targetLabel.split(' - ');
      const compositionName = rest.join(' - ').trim();
      return {
        title: t('Slot {slot}', { slot: slotLabel.trim() }),
        detail: compositionName || null,
        full: t('Trigger slot {slot}', { slot: entry.targetLabel }),
        short: t('Slot {slot}', { slot: slotLabel.trim() }),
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
    short: `${first.short} +${labels.length - 1}`,
  };
}

/**
 * Wrap a label into at most `maxLines` lines of `maxChars`: words stay whole where they fit, a
 * word longer than a line is abbreviated or cut, and the last line ends with an ellipsis when
 * text is left over. A trailing "+N" (more targets) is kept on the last line.
 */
export function wrapMIDILabel(text: string, maxChars: number, maxLines: number): string[] {
  const limit = Math.max(1, Math.floor(maxChars));
  const lineCount = Math.max(1, Math.floor(maxLines));
  const clean = text.replace(/\s+/gu, ' ').trim();
  if (!clean) return [];
  const countMatch = /\s(\+\d+)$/u.exec(clean);
  const suffix = countMatch ? countMatch[1] : '';
  const body = countMatch ? clean.slice(0, countMatch.index) : clean;
  const fits = (lines: string[]) => lines.length <= lineCount
    && (!suffix || `${lines[lines.length - 1]} ${suffix}`.length <= limit || lines.length < lineCount);
  const words = body.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const rawWord of words) {
    const word = rawWord.length > limit ? shortenMIDILabel(rawWord, limit) : rawWord;
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= limit) current = candidate;
    else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (suffix) {
    const last = lines[lines.length - 1] ?? '';
    if (`${last} ${suffix}`.length <= limit) lines[lines.length - 1] = `${last} ${suffix}`.trim();
    else lines.push(suffix);
  }
  if (fits(lines) && lines.length <= lineCount) return lines;
  // Too long: keep the first lines and shorten the last one, keeping "+N" at its end.
  const head = lines.slice(0, lineCount - 1);
  const restWords = words.slice(head.join(' ').split(' ').filter(Boolean).length).join(' ');
  const tailRoom = suffix ? limit - suffix.length - 1 : limit;
  const tail = tailRoom >= 2 ? shortenMIDILabel(restWords, tailRoom) : '';
  return [...head, [tail, suffix].filter(Boolean).join(' ')].filter(Boolean);
}
