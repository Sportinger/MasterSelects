// Live Notes dock panel: live multi-pitch detection (JIT-MPE) per audio
// source, each analysis a virtual MIDI device for the existing mappings.

import { useEffect, useState } from 'react';
import { useLivePitchStore } from '../../../stores/livePitchStore';
import { useMIDIStore } from '../../../stores/midiStore';
import { livePitchManager } from '../../../services/livePitch/livePitchManager';
import { listAudioInputDevices, requestAudioInputAccess } from '../../../services/livePitch/livePitchSources';
import type { LivePitchSourceKind } from '../../../services/livePitch/livePitchTypes';
import { describeMIDILearnTarget } from '../../../types/midi';
import { LivePitchAnalysisCard } from './LivePitchAnalysisCard';
import './LivePitchPanel.css';
import { t } from '../../../i18n';

const ADD_BUTTONS: Array<{ source: LivePitchSourceKind; label: string; title: string }> = [
  { source: 'input', label: t('+ Input'), title: t('Audio interface or microphone (pick the channel below)') },
  { source: 'tab', label: t('+ Tab'), title: t('Sound of a browser tab, e.g. a YouTube video ("Share tab audio")') },
  { source: 'track', label: t('+ Track'), title: t('Post-fader sound of a timeline track during playback') },
  { source: 'master', label: t('+ Master'), title: t('The editor\'s master output during playback') },
];

export function LivePitchPanel() {
  const analyses = useLivePitchStore((state) => state.analyses);
  const addAnalysis = useLivePitchStore((state) => state.addAnalysis);
  const learnTarget = useMIDIStore((state) => state.learnTarget);
  const [inputDevices, setInputDevices] = useState<Array<{ deviceId: string; label: string }>>([]);

  useEffect(() => {
    livePitchManager.init();
    const refresh = () => {
      void listAudioInputDevices().then(setInputDevices).catch(() => setInputDevices([]));
    };
    refresh();
    navigator.mediaDevices?.addEventListener?.('devicechange', refresh);
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', refresh);
  }, []);

  // Labels appear once a source was opened with permission; refresh after starts.
  const anyRunning = useLivePitchStore((state) => Object.values(state.runtime).some((status) => status.state === 'running'));
  useEffect(() => {
    if (anyRunning) void listAudioInputDevices().then(setInputDevices).catch(() => {});
  }, [anyRunning]);

  const learnDescription = describeMIDILearnTarget(learnTarget);
  const [inputAccessError, setInputAccessError] = useState<string | null>(null);
  const showInputs = () => {
    setInputAccessError(null);
    requestAudioInputAccess()
      .then(() => listAudioInputDevices())
      .then(setInputDevices)
      .catch((error: unknown) => setInputAccessError(error instanceof Error ? error.message : String(error)));
  };

  return (
    <div className="live-notes-panel" data-testid="live-notes-panel">
      <div className="live-notes-header">
        <div>
          <h2>{t('Live Notes')}</h2>
          <p>{t('Detects played notes live (JIT-MPE). Each analysis is a virtual MIDI device: map its notes and CCs with MIDI learn.')}</p>
        </div>
        <div className="live-notes-add">
          {ADD_BUTTONS.map((button) => (
            <button
              key={button.source}
              type="button"
              className="live-notes-button"
              title={button.title}
              onClick={(event) => {
                event.currentTarget.blur();
                addAnalysis(button.source);
              }}
            >
              {button.label}
            </button>
          ))}
        </div>
      </div>
      {learnDescription && (
        <div className="live-notes-learn-banner">
          {t('{target}: play a key for a note, or press a control\'s button below. Live CC values pause until learn ends.', { target: learnDescription })}
        </div>
      )}
      <div className="live-notes-list">
        {analyses.length === 0 && (
          <div className="live-notes-empty">
            {t('Add a source above. Tip: "+ Tab" analyses a YouTube tab; on Linux only tabs deliver sound.')}
          </div>
        )}
        {analyses.map((analysis) => (
          <LivePitchAnalysisCard
            key={analysis.id}
            analysis={analysis}
            inputDevices={inputDevices}
            onShowInputs={showInputs}
            inputAccessError={inputAccessError}
            learning={learnTarget !== null}
          />
        ))}
      </div>
    </div>
  );
}
