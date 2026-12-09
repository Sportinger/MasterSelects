// Applies a partial change to a MIDI track's instrument so that the result is always one complete
// instrument of one kind. A patch never leaves fields of the other kind on the instrument.
import {
  createDefaultMidiInstrument,
  type GmInstrument,
  type MidiInstrument,
  type SimpleSynthInstrument,
} from '../../../types/midiClip';

type InstrumentKind = MidiInstrument['kind'];
type OwnFields<T> = Record<Exclude<keyof T, 'kind' | 'gain'>, true>;

/** Fields only one kind of instrument has; `kind` and `gain` belong to both. A new field of a kind must be named here. */
const SIMPLE_SYNTH_FIELDS = {
  waveform: true, adsr: true, filter: true, filterEnv: true, pitchEnv: true, pitchBendRange: true, lfos: true, modMatrix: true,
} satisfies OwnFields<SimpleSynthInstrument>;
const GM_FIELDS = { program: true, isDrum: true } satisfies OwnFields<GmInstrument>;

const OWN_FIELDS: Record<InstrumentKind, ReadonlySet<string>> = {
  'simple-synth': new Set(Object.keys(SIMPLE_SYNTH_FIELDS)),
  gm: new Set(Object.keys(GM_FIELDS)),
};
const SHARED_FIELDS: ReadonlySet<string> = new Set(['kind', 'gain']);

export interface MidiInstrumentPatchResult {
  instrument: MidiInstrument;
  /** The patch named no kind but only fits the other one, so the instrument became that kind. */
  switchedTo?: InstrumentKind;
  /** Patch fields the resulting instrument does not have. They were left out. */
  ignoredFields: string[];
}

export function applyMidiInstrumentPatch(
  current: MidiInstrument,
  patch: Partial<MidiInstrument>,
): MidiInstrumentPatchResult {
  const given = Object.entries(patch).filter(([, value]) => value !== undefined);
  const otherKind: InstrumentKind = current.kind === 'gm' ? 'simple-synth' : 'gm';
  const namesOther = given.some(([field]) => OWN_FIELDS[otherKind].has(field));
  const namesCurrent = given.some(([field]) => OWN_FIELDS[current.kind].has(field));
  const inferred = patch.kind === undefined && namesOther && !namesCurrent;
  const kind: InstrumentKind = patch.kind ?? (inferred ? otherKind : current.kind);

  const accepted = given.filter(([field]) => SHARED_FIELDS.has(field) || OWN_FIELDS[kind].has(field));
  const ignoredFields = given.filter((entry) => !accepted.includes(entry)).map(([field]) => field);

  // A new kind starts from that kind's defaults, so nothing of the old instrument stays behind.
  const base = kind === current.kind ? current : createDefaultMidiInstrument(kind);
  const instrument = { ...base, ...Object.fromEntries(accepted), kind } as MidiInstrument;
  if (instrument.kind === 'simple-synth' && base.kind === 'simple-synth') {
    const adsrPatch = (patch as Partial<SimpleSynthInstrument>).adsr;
    instrument.adsr = { ...base.adsr, ...(adsrPatch ?? {}) };
  }
  return { instrument, ...(inferred ? { switchedTo: kind } : {}), ignoredFields };
}
