// One Live Notes analysis: source, channel, deadline, sensitivity, MIDI
// channel, outputs with learn buttons, level meter, piano roll, tempo and drum pattern.

import { useMemo } from 'react';
import { InspectorSection } from '../../inspector/InspectorPrimitives';
import { InspectorSelect, type InspectorSelectOption } from '../../inspector/InspectorSelect';
import { ResolveInspectorNumberRow } from '../properties/resolveInspector/ResolveInspectorNumberRow';
import { ResolveInspectorRow } from '../properties/resolveInspector/ResolveInspectorPrimitives';
import { useLivePitchStore, IDLE_LIVE_PITCH_STATUS } from '../../../stores/livePitchStore';
import { useTimelineStore } from '../../../stores/timeline';
import { livePitchManager } from '../../../services/livePitch/livePitchManager';
import { resolveDeadlineHead, DEFAULT_LIVE_PITCH_DEADLINE_MS } from '../../../services/livePitch/jitMpeCalibration';
import { LIVE_NOTES_CC, type LiveNotesLearnControl } from '../../../services/livePitch/liveNotesMidiDevice';
import { LIVE_NOTES_PITCH_CLASS_NAMES } from '../../../services/livePitch/liveNotesParameterMapping';
import { needsBeatModel, type LivePitchAnalysisSettings, type LivePitchOutputs } from '../../../services/livePitch/livePitchTypes';
import { getMIDINoteName } from '../../../types/midi';
import { LiveRhythmStrip } from './LiveRhythmStrip';
import { LiveTaughtParts } from './LiveTaughtParts';
import { LiveVoicesStrip } from './LiveVoicesStrip';
import { LivePitchRollCanvas } from './LivePitchRollCanvas';
import { t, tx } from '../../../i18n';

const PITCH_CLASSES = LIVE_NOTES_PITCH_CLASS_NAMES;
const SOURCE_LABELS: Record<LivePitchAnalysisSettings['source'], string> = {
  input: t('Audio input'),
  tab: t('Browser tab'),
  track: t('Timeline track'),
  master: t('Master bus'),
};

interface OutputRow {
  key: keyof LivePitchOutputs;
  label: string;
  detail: string;
  learn?: Array<{ control: LiveNotesLearnControl; label: string }>;
}

const OUTPUT_ROWS: OutputRow[] = [
  { key: 'notes', label: tx('music', 'Notes'), detail: t('Note-On/Off (play a key to learn)') },
  { key: 'level', label: t('Level'), detail: t('CC {cc}', { cc: LIVE_NOTES_CC.level }), learn: [{ control: 'level', label: t('Send') }] },
  {
    key: 'onset',
    label: t('Attack'),
    detail: t('CC {trigger} trigger, CC {strength} strength', { trigger: LIVE_NOTES_CC.onset, strength: LIVE_NOTES_CC.onsetStrength }),
    learn: [{ control: 'onset', label: tx('midi output', 'Trigger') }, { control: 'onsetStrength', label: t('Strength') }],
  },
  {
    key: 'drums',
    label: t('Drums'),
    detail: t('CC {kick} kick, {snare} snare, {hat} hi-hat', { kick: LIVE_NOTES_CC.kick, snare: LIVE_NOTES_CC.snare, hat: LIVE_NOTES_CC.hat }),
    learn: [{ control: 'kick', label: t('Kick') }, { control: 'snare', label: t('Snare') }, { control: 'hat', label: t('Hat') }],
  },
  {
    key: 'bands',
    label: t('Bands'),
    detail: t('CC {bass} bass, {mids} mids, {highs} highs', { bass: LIVE_NOTES_CC.bass, mids: LIVE_NOTES_CC.mids, highs: LIVE_NOTES_CC.highs }),
    learn: [{ control: 'bass', label: t('Bass') }, { control: 'mids', label: t('Mids') }, { control: 'highs', label: t('Highs') }],
  },
  {
    key: 'beat',
    label: t('Beat'),
    detail: t('CC {pulse} pulse, {beatPhase} beat phase, {barPhase} bar phase', {
      pulse: LIVE_NOTES_CC.beat, beatPhase: LIVE_NOTES_CC.beatPhase, barPhase: LIVE_NOTES_CC.barPhase,
    }),
    learn: [{ control: 'beat', label: t('Beat') }, { control: 'beatPhase', label: t('Phase') }, { control: 'barPhase', label: t('Bar') }],
  },
  {
    key: 'tempo',
    label: t('Tempo'),
    detail: t('CC {cc} (60 BPM = 1, 200 BPM = 127)', { cc: LIVE_NOTES_CC.tempo }),
    learn: [{ control: 'tempo', label: t('Send') }],
  },
  {
    key: 'pattern',
    label: t('Pattern'),
    detail: t('CC {cc} (pulses on the learned groove)', { cc: LIVE_NOTES_CC.pattern }),
    learn: [{ control: 'pattern', label: t('Send') }],
  },
  {
    key: 'voices',
    label: t('Bass / melody'),
    detail: t('CC {bassNote}/{bassStrength} bass, {melodyNote}/{melodyStrength} melody (note / strength)', {
      bassNote: LIVE_NOTES_CC.bassNote, bassStrength: LIVE_NOTES_CC.bassStrength,
      melodyNote: LIVE_NOTES_CC.melodyNote, melodyStrength: LIVE_NOTES_CC.melodyStrength,
    }),
    learn: [
      { control: 'bassNote', label: t('Bass') }, { control: 'bassStrength', label: t('Str') },
      { control: 'melodyNote', label: t('Melody') }, { control: 'melodyStrength', label: t('Str') },
    ],
  },
  {
    key: 'parts',
    label: t('Split parts'),
    detail: t('CC {first}-{last} (needs Split instruments)', { first: LIVE_NOTES_CC.partDrums, last: LIVE_NOTES_CC.partRest }),
    learn: [
      { control: 'partDrums', label: t('Drums') }, { control: 'partBass', label: t('Bass') },
      { control: 'partVocals', label: t('Vocals') }, { control: 'partRest', label: t('Rest') },
    ],
  },
  {
    key: 'instruments',
    label: t('Instruments'),
    detail: t('how sure each one sounds (needs Split instruments)'),
    learn: [
      { control: 'piano', label: t('Piano') }, { control: 'guitar', label: t('Guitar') }, { control: 'synth', label: t('Synth') },
      { control: 'strings', label: t('Strings') }, { control: 'winds', label: t('Winds') }, { control: 'voice', label: t('Voice') },
    ],
  },
  {
    key: 'count',
    label: t('Note count'),
    detail: t('CC {cc} (12 notes = 127)', { cc: LIVE_NOTES_CC.count }),
    learn: [{ control: 'count', label: t('Send') }],
  },
  {
    key: 'range',
    label: t('Lowest / highest'),
    detail: t('CC {lowest} / {highest} (note number)', { lowest: LIVE_NOTES_CC.lowest, highest: LIVE_NOTES_CC.highest }),
    learn: [{ control: 'lowest', label: t('Low') }, { control: 'highest', label: t('High') }],
  },
  {
    key: 'pitchClass',
    label: t('Pitch class'),
    detail: t('CC {cc} (C = 0 ... B = 127)', { cc: LIVE_NOTES_CC.pitchClass }),
    learn: [{ control: 'pitchClass', label: t('Send') }],
  },
  {
    key: 'chroma',
    label: t('Chroma'),
    detail: t('CC {first}-{last} (C ... B)', { first: LIVE_NOTES_CC.chromaBase, last: LIVE_NOTES_CC.chromaBase + 11 }),
    learn: PITCH_CLASSES.map((name, pc) => ({ control: `chroma${pc}` as LiveNotesLearnControl, label: name })),
  },
];

const SPLIT_OPTIONS: InspectorSelectOption[] = [
  { value: 'off', label: t('Off') },
  { value: 'fast', label: t('Fast') },
  { value: 'better', label: t('Better, later') },
];

interface LivePitchAnalysisCardProps {
  analysis: LivePitchAnalysisSettings;
  inputDevices: Array<{ deviceId: string; label: string }>;
  /** Asks for microphone access so every input appears with its name. */
  onShowInputs: () => void;
  inputAccessError: string | null;
  learning: boolean;
}

function formatDb(db: number): string {
  return db <= -100 ? '-inf' : `${db.toFixed(0)} dB`;
}

export function LivePitchAnalysisCard({ analysis, inputDevices, onShowInputs, inputAccessError, learning }: LivePitchAnalysisCardProps) {
  const status = useLivePitchStore((state) => state.runtime[analysis.id]) ?? IDLE_LIVE_PITCH_STATUS;
  const updateAnalysis = useLivePitchStore((state) => state.updateAnalysis);
  const removeAnalysis = useLivePitchStore((state) => state.removeAnalysis);
  const tracks = useTimelineStore((state) => state.tracks);
  const running = status.state === 'running' || status.state === 'starting';
  const head = resolveDeadlineHead(analysis.deadlineMs);
  const update = (patch: Partial<LivePitchAnalysisSettings>) => updateAnalysis(analysis.id, patch);

  const toggleRunning = (enabled: boolean) => {
    if (enabled) {
      livePitchManager.start(analysis.id).catch(() => {
        // The status row shows the error.
      });
    } else {
      livePitchManager.stop(analysis.id);
    }
  };

  const channelOptions = useMemo<InspectorSelectOption[]>(() => {
    const count = Math.max(status.channels, analysis.channel + 1, 2);
    return [
      { value: '-1', label: t('Mono sum (all channels)') },
      ...Array.from({ length: count }, (_, index) => ({ value: String(index), label: t('Channel {number}', { number: index + 1 }) })),
    ];
  }, [status.channels, analysis.channel]);

  const deviceOptions: InspectorSelectOption[] = [
    { value: '', label: t('Default input') },
    ...inputDevices.filter((device) => device.deviceId && device.deviceId !== 'default')
      .map((device) => ({ value: device.deviceId, label: device.label })),
  ];
  const trackOptions: InspectorSelectOption[] = [
    { value: '', label: t('Choose a track') },
    ...tracks.filter((track) => track.type === 'audio' || track.type === 'midi')
      .map((track) => ({ value: track.id, label: track.name })),
  ];
  const midiChannelOptions: InspectorSelectOption[] = Array.from({ length: 16 }, (_, index) => ({
    value: String(index + 1),
    label: t('Channel {number}', { number: index + 1 }),
  }));

  const outputRows: OutputRow[] = [
    {
      key: 'taught',
      label: t('Taught parts'),
      detail: t('CC {playingFirst}-{playingLast} playing, {positionFirst}-{positionLast} position', {
        playingFirst: LIVE_NOTES_CC.taughtPlayingBase, playingLast: LIVE_NOTES_CC.taughtPlayingBase + 7,
        positionFirst: LIVE_NOTES_CC.taughtPositionBase, positionLast: LIVE_NOTES_CC.taughtPositionBase + 7,
      }),
      learn: analysis.taughtParts.toSorted((a, b) => a.slot - b.slot).flatMap(({ name, slot }) => [
        { control: `taughtPlaying${slot}` as const, label: name },
        { control: `taughtPosition${slot}` as const, label: t('Pos') },
      ]),
    },
    ...OUTPUT_ROWS,
  ];
  const levelPercent = Math.max(0, Math.min(100, ((status.levelDb + 60) / 60) * 100));
  const notesText = status.notes.length
    ? status.notes.map((note) => getMIDINoteName(note)).join(' ')
    : running ? t('no notes') : '';

  return (
    <div className="live-notes-card" data-testid={`live-notes-card-${analysis.id}`}>
      {/* A stopped analysis stays open and editable: the source, channel and outputs are chosen
          before it starts. Starting and stopping use the visible button, not a section switch. */}
      <InspectorSection
        variant="resolve"
        title={t('{analysis} ({source})', { analysis: analysis.label, source: SOURCE_LABELS[analysis.source] })}
        headerActions={(
          <>
          <button
            type="button"
            className={`live-notes-button live-notes-start${running ? ' is-running' : ''}`}
            data-testid={`live-notes-start-${analysis.id}`}
            disabled={status.state === 'starting'}
            onClick={(event) => {
              event.currentTarget.blur();
              toggleRunning(!running);
            }}
            title={running ? t('Stop this analysis') : (analysis.source === 'tab'
              ? t('Start: Chrome asks which tab to share; tick "Share tab audio"')
              : t('Start this analysis'))}
          >
            {status.state === 'starting' ? t('Starting...') : running ? t('Stop') : tx('verb', 'Start')}
          </button>
          <button
            type="button"
            className="live-notes-button live-notes-button--quiet"
            onClick={() => {
              livePitchManager.stop(analysis.id);
              removeAnalysis(analysis.id);
            }}
            title={t('Remove this analysis')}
          >
            {t('Remove')}
          </button>
          </>
        )}
      >
        {analysis.source === 'input' && (
          <ResolveInspectorRow label={t('Input')}>
            <InspectorSelect ariaLabel={t('Audio input')} value={analysis.deviceId} options={deviceOptions}
              onChange={(deviceId) => update({ deviceId })} />
          </ResolveInspectorRow>
        )}
        {analysis.source === 'input' && deviceOptions.length <= 1 && (
          <div className="live-notes-input-access">
            <button
              type="button"
              className="live-notes-button"
              onClick={(event) => {
                event.currentTarget.blur();
                onShowInputs();
              }}
            >
              {t('Show all inputs')}
            </button>
            <span className="live-notes-muted">{t('Chrome asks once for microphone access, then lists every input (audio interface, USB, ...).')}</span>
            {inputAccessError && <div className="live-notes-error" role="alert">{inputAccessError}</div>}
          </div>
        )}
        {analysis.source === 'track' && (
          <ResolveInspectorRow label={t('Track')}>
            <InspectorSelect ariaLabel={t('Timeline track')} value={analysis.trackId} options={trackOptions}
              onChange={(trackId) => update({ trackId })} />
          </ResolveInspectorRow>
        )}
        <ResolveInspectorRow label={t('Channel')} title={t('Which channel of the source is analysed')}>
          <InspectorSelect ariaLabel={t('Source channel')} value={String(analysis.channel)} options={channelOptions}
            onChange={(value) => update({ channel: Number(value) })} />
        </ResolveInspectorRow>
        <ResolveInspectorNumberRow
          label={t('Deadline')}
          value={analysis.deadlineMs}
          defaultValue={DEFAULT_LIVE_PITCH_DEADLINE_MS}
          min={0}
          max={200}
          step={10}
          suffix=" ms"
          title={t('Longer deadline = later but more accurate notes. Uses the {ms} ms head.', { ms: head.delayFrames * 20 })}
          onChange={(deadlineMs) => update({ deadlineMs: Math.round(deadlineMs) })}
        />
        <ResolveInspectorNumberRow
          label={t('Sensitivity')}
          value={analysis.sensitivity}
          defaultValue={0}
          min={-2}
          max={2}
          step={0.1}
          decimals={1}
          title={t('Shifts the calibrated decision threshold; higher detects quieter notes (and more false ones)')}
          onChange={(sensitivity) => update({ sensitivity })}
        />
        <ResolveInspectorRow
          label={t('Split instruments')}
          title={t('Separates drums, bass, vocals and the rest on the graphics card, so bass and melody read better from a full mix. Keep it off with one input per instrument.')}
        >
          <InspectorSelect ariaLabel={t('Split instruments')} value={analysis.split} options={SPLIT_OPTIONS}
            onChange={(value) => update({ split: value as LivePitchAnalysisSettings['split'] })} />
        </ResolveInspectorRow>
        <ResolveInspectorRow label={t('MIDI out')} title={t('Channel of the virtual MIDI device; give each analysis its own')}>
          <InspectorSelect ariaLabel={t('MIDI channel')} value={String(analysis.midiChannel)} options={midiChannelOptions}
            onChange={(value) => update({ midiChannel: Number(value) })} />
        </ResolveInspectorRow>

        <div className="live-notes-status" data-state={status.state}>
          <div className="live-notes-meter" title={t('Level {level}, peak {peak}', { level: formatDb(status.levelDb), peak: formatDb(status.peakDb) })}>
            <div className="live-notes-meter-fill" style={{ width: `${levelPercent}%` }} />
          </div>
          <div className="live-notes-status-line" data-testid={`live-notes-held-${analysis.id}`}>
            {notesText}
            {status.dominantPitchClass !== null && running ? `  (${PITCH_CLASSES[status.dominantPitchClass]})` : ''}
          </div>
          <div className="live-notes-status-line live-notes-muted">
            {status.state === 'starting' && t('Starting...')}
            {status.state === 'running' && t('{source}, {channels} ch @ {rate} Hz, latency ~{latency} ms (deadline {deadline} ms, compute {compute} ms)', {
              source: status.sourceLabel,
              channels: status.channels,
              rate: status.inputRate,
              latency: status.latencyMs.toFixed(0),
              deadline: status.deadlineMs,
              compute: status.computeMs.toFixed(1),
            })}
            {status.state === 'stopped' && t('Stopped')}
          </div>
          {status.error && <div className="live-notes-error" role="alert">{t(status.error)}</div>}
        </div>
        <LivePitchRollCanvas analysisId={analysis.id} running={running} />
        <LiveRhythmStrip
          analysisId={analysis.id}
          running={running}
          tracking={needsBeatModel(analysis.outputs)}
          bpm={status.bpm}
          confidence={status.beatConfidence}
        />

        <LiveVoicesStrip voices={running ? status.voices : null} split={analysis.split} />
        <LiveTaughtParts analysis={analysis} status={status} />

        <div className="live-notes-outputs">
          {outputRows.map((row) => (
            <div key={row.key} className="live-notes-output-row">
              <label className="live-notes-checkbox" title={row.detail}>
                <input
                  type="checkbox"
                  checked={analysis.outputs[row.key]}
                  onChange={(event) => update({ outputs: { ...analysis.outputs, [row.key]: event.target.checked } })}
                />
                <span>{row.label}</span>
              </label>
              <span className="live-notes-muted live-notes-output-detail">{row.detail}</span>
              {row.learn && (
                <span className="live-notes-learn-buttons">
                  {row.learn.map((learn) => (
                    <button
                      key={learn.control}
                      type="button"
                      className="live-notes-button"
                      disabled={!analysis.outputs[row.key]}
                      title={learning
                        ? t('Send this control now to finish MIDI learn')
                        : t('Send this control once (use while MIDI learn waits; the live values pause during learn)')}
                      onClick={(event) => {
                        event.currentTarget.blur();
                        livePitchManager.sendLearn(analysis.id, learn.control);
                      }}
                    >
                      {learn.label}
                    </button>
                  ))}
                </span>
              )}
            </div>
          ))}
        </div>
      </InspectorSection>
    </div>
  );
}
