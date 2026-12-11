// Bass and melody note, the level of each split part and the instruments heard.

import { getMIDINoteName } from '../../../types/midi';
import { t } from '../../../i18n';
import { LIVE_INSTRUMENTS, LIVE_PARTS, type LiveSplitMode, type LiveVoicesFrame } from '../../../services/livePitch/voices/liveVoicesTypes';

const PART_LABELS = { drums: t('Drums'), bass: t('Bass'), vocals: t('Vocals'), rest: t('Rest') };
const INSTRUMENT_LABELS = {
  piano: t('piano'), guitar: t('guitar'), synth: t('synthesizer'), strings: t('strings'), winds: t('winds'), voice: t('voice'),
};

function splitText(voices: LiveVoicesFrame): string {
  if (voices.split === 'connecting') return t('Splitting: connecting...');
  if (voices.split === 'loading') return t('Splitting: loading the model...');
  if (voices.split === 'offline') return t('Splitting server is not running (npm run live-stems)');
  const heard = LIVE_INSTRUMENTS.filter((name) => (voices.instruments?.[name] ?? 0) >= 0.3)
    .toSorted((a, b) => voices.instruments![b] - voices.instruments![a]).slice(0, 3);
  return t('Hears: {instruments}  (graphics card {ms} ms per step)', {
    instruments: heard.map((name) => INSTRUMENT_LABELS[name]).join(', ') || '...',
    ms: voices.passMs.toFixed(0),
  });
}

export function LiveVoicesStrip({ voices, split }: { voices: LiveVoicesFrame | null; split: LiveSplitMode }) {
  if (!voices) return null;
  const note = (value: number | null) => (value === null ? '–' : getMIDINoteName(value));
  return (
    <div className="live-notes-voices" data-testid="live-notes-voices">
      <span>{t('Bass')} <b>{note(voices.bass.note)}</b></span>
      <span>{t('Melody')} <b>{note(voices.melody.note)}</b></span>
      {split !== 'off' && voices.parts && LIVE_PARTS.map((part) => (
        <span key={part} className="live-notes-part" title={t('{part} level', { part: PART_LABELS[part] })}>
          {PART_LABELS[part]}
          <span className="live-notes-meter"><span className="live-notes-meter-fill" style={{ width: `${voices.parts![part] * 100}%` }} /></span>
        </span>
      ))}
      {split !== 'off' && <span className="live-notes-muted live-notes-voices-text">{splitText(voices)}</span>}
    </div>
  );
}
