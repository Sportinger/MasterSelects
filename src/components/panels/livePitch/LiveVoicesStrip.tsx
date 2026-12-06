// Bass and melody note, the level of each split part and the instruments heard.

import { getMIDINoteName } from '../../../types/midi';
import { LIVE_INSTRUMENTS, LIVE_PARTS, type LiveSplitMode, type LiveVoicesFrame } from '../../../services/livePitch/voices/liveVoicesTypes';

const PART_LABELS = { drums: 'Drums', bass: 'Bass', vocals: 'Vocals', rest: 'Rest' } as const;
const INSTRUMENT_LABELS = { piano: 'piano', guitar: 'guitar', synth: 'synthesizer', strings: 'strings', winds: 'winds', voice: 'voice' } as const;

function splitText(voices: LiveVoicesFrame): string {
  if (voices.split === 'connecting') return 'Splitting: connecting...';
  if (voices.split === 'loading') return 'Splitting: loading the model...';
  if (voices.split === 'offline') return 'Splitting server is not running (npm run live-stems)';
  const heard = LIVE_INSTRUMENTS.filter((name) => (voices.instruments?.[name] ?? 0) >= 0.12)
    .toSorted((a, b) => voices.instruments![b] - voices.instruments![a]).slice(0, 3);
  return `Hears: ${heard.map((name) => INSTRUMENT_LABELS[name]).join(', ') || '...'}  (graphics card ${voices.passMs.toFixed(0)} ms per step)`;
}

export function LiveVoicesStrip({ voices, split }: { voices: LiveVoicesFrame | null; split: LiveSplitMode }) {
  if (!voices) return null;
  const note = (value: number | null) => (value === null ? '–' : getMIDINoteName(value));
  return (
    <div className="live-notes-voices" data-testid="live-notes-voices">
      <span>Bass <b>{note(voices.bass.note)}</b></span>
      <span>Melody <b>{note(voices.melody.note)}</b></span>
      {split !== 'off' && voices.parts && LIVE_PARTS.map((part) => (
        <span key={part} className="live-notes-part" title={`${PART_LABELS[part]} level`}>
          {PART_LABELS[part]}
          <span className="live-notes-meter"><span className="live-notes-meter-fill" style={{ width: `${voices.parts![part] * 100}%` }} /></span>
        </span>
      ))}
      {split !== 'off' && <span className="live-notes-muted live-notes-voices-text">{splitText(voices)}</span>}
    </div>
  );
}
