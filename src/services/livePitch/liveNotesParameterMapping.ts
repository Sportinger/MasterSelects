// Map a parameter straight to a Live Notes output from its MIDI context menu (Properties), without
// MIDI learn: the binding listens to the output's CC on the analysis's channel. An output that is
// switched off in the analysis is switched on. Notes still need a played key: that learn takes
// only notes from the analysis's channel.

import { useLivePitchStore } from '../../stores/livePitchStore';
import { setParameterMIDIBinding, startLearningParameterMIDIBinding } from '../midi/midiBindingMutations';
import { getMIDINoteName, type MIDIParameterBinding, type MIDIParameterMessageBinding, type MIDIParameterTarget } from '../../types/midi';
import { LIVE_NOTES_CC, learnControlNumber, type LiveNotesLearnControl } from './liveNotesMidiDevice';
import { MAX_TAUGHT_PARTS } from './parts/taughtParts';
import type { LivePitchAnalysisSettings, LivePitchOutputs } from './livePitchTypes';
import { t } from '../../i18n';

export interface LiveNotesMappableOutput {
  control: LiveNotesLearnControl;
  label: string;
  /** The analysis switch that sends this CC. */
  output: keyof LivePitchOutputs;
  /** Damp smooths continuous values; triggers and steps jump. */
  damping: boolean;
  /** Starts a group in the menu. */
  separated?: boolean;
}

/** The CC outputs in menu order (Chroma has its own list). */
export const LIVE_NOTES_MAPPABLE_OUTPUTS: readonly LiveNotesMappableOutput[] = [
  { control: 'level', label: t('Level (loudness)'), output: 'level', damping: true },
  { control: 'onset', label: t('Attack'), output: 'onset', damping: false },
  { control: 'onsetStrength', label: t('Attack strength'), output: 'onset', damping: true },
  { control: 'kick', label: t('Kick'), output: 'drums', damping: false, separated: true },
  { control: 'snare', label: t('Snare'), output: 'drums', damping: false },
  { control: 'hat', label: t('Hi-hat'), output: 'drums', damping: false },
  { control: 'bass', label: t('Bass'), output: 'bands', damping: false },
  { control: 'mids', label: t('Mids'), output: 'bands', damping: false },
  { control: 'highs', label: t('Highs'), output: 'bands', damping: false },
  { control: 'beat', label: t('Beat'), output: 'beat', damping: false },
  { control: 'beatPhase', label: t('Beat phase'), output: 'beat', damping: false },
  { control: 'barPhase', label: t('Bar phase'), output: 'beat', damping: false },
  { control: 'tempo', label: t('Tempo'), output: 'tempo', damping: true },
  { control: 'pattern', label: t('Pattern (groove)'), output: 'pattern', damping: false },
  { control: 'bassNote', label: t('Bass note'), output: 'voices', damping: true, separated: true },
  { control: 'bassStrength', label: t('Bass strength'), output: 'voices', damping: false },
  { control: 'melodyNote', label: t('Melody note'), output: 'voices', damping: true },
  { control: 'melodyStrength', label: t('Melody strength'), output: 'voices', damping: false },
  { control: 'partDrums', label: t('Split: drums'), output: 'parts', damping: false, separated: true },
  { control: 'partBass', label: t('Split: bass'), output: 'parts', damping: false },
  { control: 'partVocals', label: t('Split: vocals'), output: 'parts', damping: false },
  { control: 'partRest', label: t('Split: rest'), output: 'parts', damping: false },
  { control: 'piano', label: t('Hears piano'), output: 'instruments', damping: true },
  { control: 'guitar', label: t('Hears guitar'), output: 'instruments', damping: true },
  { control: 'synth', label: t('Hears synthesizer'), output: 'instruments', damping: true },
  { control: 'strings', label: t('Hears strings'), output: 'instruments', damping: true },
  { control: 'winds', label: t('Hears winds'), output: 'instruments', damping: true },
  { control: 'voice', label: t('Hears voice'), output: 'instruments', damping: true },
  { control: 'count', label: t('Note count'), output: 'count', damping: true, separated: true },
  { control: 'lowest', label: t('Lowest note'), output: 'range', damping: true },
  { control: 'highest', label: t('Highest note'), output: 'range', damping: true },
  { control: 'pitchClass', label: t('Pitch class'), output: 'pitchClass', damping: false },
];

export const LIVE_NOTES_PITCH_CLASS_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export const LIVE_NOTES_CHROMA_OUTPUTS: readonly LiveNotesMappableOutput[] = LIVE_NOTES_PITCH_CLASS_NAMES.map((name, pc) => ({
  control: `chroma${pc}` as LiveNotesLearnControl,
  label: name,
  output: 'chroma',
  damping: true,
}));

/** Two outputs per taught part, by its name. */
export function taughtPartOutputs(analysis: Pick<LivePitchAnalysisSettings, 'taughtParts'>): LiveNotesMappableOutput[] {
  return analysis.taughtParts.toSorted((a, b) => a.slot - b.slot).flatMap(({ name, slot }): LiveNotesMappableOutput[] => [
    { control: `taughtPlaying${slot}`, label: t('{name}: playing', { name }), output: 'taught', damping: false },
    { control: `taughtPosition${slot}`, label: t('{name}: position', { name }), output: 'taught', damping: true },
  ]);
}

/** Slot of a taught part's CC whose part was deleted: the next part taught takes it over. */
function emptyTaughtLabel(control: number): string | null {
  const slot = control - LIVE_NOTES_CC.taughtPlayingBase;
  return slot >= 0 && slot < 2 * MAX_TAUGHT_PARTS ? t('Deleted part {number}', { number: (slot % MAX_TAUGHT_PARTS) + 1 }) : null;
}

export function getLiveNotesOutputMessage(
  analysis: Pick<LivePitchAnalysisSettings, 'midiChannel'>,
  control: LiveNotesLearnControl,
): MIDIParameterMessageBinding {
  return { type: 'control-change', channel: analysis.midiChannel, control: learnControlNumber(control) };
}

/** Whether `binding` listens to this output of the analysis. */
export function isBoundToLiveNotesOutput(
  binding: Pick<MIDIParameterBinding, 'message'> | null | undefined,
  analysis: Pick<LivePitchAnalysisSettings, 'midiChannel'>,
  control: LiveNotesLearnControl,
): boolean {
  const message = binding?.message;
  return message?.type === 'control-change' &&
    message.channel === analysis.midiChannel &&
    message.control === learnControlNumber(control);
}

/** The Live Notes output a binding listens to ("Live Notes 1", "Level"), or null. */
export function findLiveNotesBindingSource(
  binding: Pick<MIDIParameterBinding, 'message'> | null | undefined,
  analyses: readonly LivePitchAnalysisSettings[],
): { analysis: LivePitchAnalysisSettings; label: string } | null {
  const message = binding?.message;
  if (!message) return null;
  const analysis = analyses.find((candidate) => candidate.midiChannel === message.channel);
  if (!analysis) return null;
  if (message.type === 'note') return { analysis, label: t('Note {note}', { note: getMIDINoteName(message.note) }) };
  const output = [...LIVE_NOTES_MAPPABLE_OUTPUTS, ...taughtPartOutputs(analysis)].find((candidate) => learnControlNumber(candidate.control) === message.control);
  if (output) return { analysis, label: output.label };
  const chroma = LIVE_NOTES_CHROMA_OUTPUTS.find((candidate) => learnControlNumber(candidate.control) === message.control);
  if (chroma) return { analysis, label: t('Chroma {name}', { name: chroma.label }) };
  const empty = emptyTaughtLabel(message.control);
  return empty ? { analysis, label: empty } : null;
}

function switchOutputOn(analysisId: string, output: keyof LivePitchOutputs): LivePitchAnalysisSettings | null {
  const store = useLivePitchStore.getState();
  const analysis = store.analyses.find((candidate) => candidate.id === analysisId);
  if (!analysis) return null;
  // The split outputs stay silent without splitting.
  if ((output === 'parts' || output === 'instruments') && analysis.split === 'off') store.updateAnalysis(analysis.id, { split: 'fast' });
  if (!analysis.outputs[output]) store.updateAnalysis(analysis.id, { outputs: { ...analysis.outputs, [output]: true } });
  return analysis;
}

/** How far Live Notes moves a placement value from where it is set; a full range would throw the picture out of frame. */
const PLACEMENT_TRAVEL: ReadonlyArray<readonly [RegExp, number]> = [
  [/^(?:scale\.\w+|speed)$|^effect\..+\.zoom[XY]?$/u, 1],
  [/^(?:position|anchor)\.[xy]$/u, 0.5],
  [/^position\.z$/u, 2],
  [/^rotation\.[xyz]$/u, 90],
];

/**
 * The range an output drives. Silence leaves a value that can go both ways (and a zoom) where it is set,
 * and sound moves it up from there. The beat and bar clocks run through the whole range instead.
 */
export function liveNotesRange(target: MIDIParameterTarget, control: LiveNotesLearnControl): { min?: number; max?: number } {
  const { min, max, currentValue } = target;
  const travel = PLACEMENT_TRAVEL.find(([pattern]) => pattern.test(target.property))?.[1];
  const clock = control === 'beatPhase' || control === 'barPhase';
  if (clock || min === undefined || max === undefined || currentValue === undefined || currentValue >= max) return { min, max };
  if (travel === undefined && min >= 0) return { min, max };
  return { min: Math.max(min, currentValue), max: Math.min(max, currentValue + (travel ?? Infinity)) };
}

/** Bind the parameter to an output's CC: a range that suits it, Damp as the output suits. */
export function mapParameterToLiveNotesOutput(
  target: MIDIParameterTarget,
  analysisId: string,
  output: LiveNotesMappableOutput,
): boolean {
  const analysis = switchOutputOn(analysisId, output.output);
  if (!analysis) return false;
  setParameterMIDIBinding(target, getLiveNotesOutputMessage(analysis, output.control), {
    ...liveNotesRange(target, output.control),
    damping: output.damping,
  });
  return true;
}

/** Learn the next note this analysis plays (other MIDI keeps working meanwhile). */
export function learnParameterFromLiveNotesNote(target: MIDIParameterTarget, analysisId: string): boolean {
  const analysis = switchOutputOn(analysisId, 'notes');
  if (!analysis) return false;
  startLearningParameterMIDIBinding(target, { channel: analysis.midiChannel, sourceLabel: analysis.label });
  return true;
}
