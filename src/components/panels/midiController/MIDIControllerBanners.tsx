// Banners above the controller picture: Enable MIDI, a pending Assign, Calibrate mode, unknown
// positions (MIDImix: SEND ALL) and the selected control.

import { useMIDI } from '../../../hooks/useMIDI';
import { useMIDIControllerStore } from '../../../stores/midiControllerStore';
import { describeMIDILearnTarget, getMIDIPermissionHelpText } from '../../../types/midi';
import { cancelMIDIControllerAssign } from '../../../services/midi/controller/midiControllerAssign';
import { formatMIDIControlMessage } from '../../../services/midi/controller/midiControllerProfiles';
import { useMIDIStore } from '../../../stores/midiStore';
import type { MIDIControllerProfile } from '../../../services/midi/controller/midiControllerProfiles';
import { getMIDIMessageKey } from '../../../services/midi/controller/midiControllerProfiles';
import type { MIDIControllerCalibrationApi } from './useMIDIControllerCalibration';
import { useMIDIUnknownCount, type MIDIControllerLiveSource } from './useMIDIControllerLive';
import { t } from '../../../i18n';

/** Rendered only while MIDI is off (useMIDI subscribes to the whole MIDI store). */
export function MIDIEnableBanner() {
  const { enableMIDI, connectionStatus, connectionError, permissionState, isSupported } = useMIDI();
  const help = permissionState === 'denied' || permissionState === 'unsupported'
    ? getMIDIPermissionHelpText(permissionState)
    : null;
  return (
    <div className="midi-controller-banner is-warning">
      <span>{t('MIDI is off. Turn it on to see the controller move.')}</span>
      <button
        type="button"
        className="midi-controller-button midi-controller-button--primary"
        onClick={() => void enableMIDI()}
        disabled={connectionStatus === 'requesting' || (!isSupported && permissionState === 'unsupported')}
      >
        {connectionStatus === 'requesting' ? t('Waiting for the browser…') : t('Enable MIDI')}
      </button>
      {(connectionError || help) && <span className="midi-controller-banner-help">{connectionError ?? help}</span>}
    </div>
  );
}

export function MIDIAssignBanner() {
  const assignTarget = useMIDIControllerStore((state) => state.assignTarget);
  const assignNotice = useMIDIControllerStore((state) => state.assignNotice);
  const learnTarget = useMIDIStore((state) => state.learnTarget);
  const cancelLearning = useMIDIStore((state) => state.cancelLearning);
  const setAssignTarget = useMIDIControllerStore((state) => state.setAssignTarget);
  if (assignTarget) {
    return (
      <div className="midi-controller-banner is-accent">
        <span>
          Assign to <strong>{assignTarget.controlName}</strong> ({formatMIDIControlMessage(assignTarget.message)}):
          right-click a parameter in Properties, then Learn MIDI.
        </span>
        <button type="button" className="midi-controller-button" onClick={cancelMIDIControllerAssign}>{t('Cancel')}</button>
      </div>
    );
  }
  if (assignNotice) {
    return (
      <div className="midi-controller-banner is-warning">
        <span>{assignNotice}</span>
        <button type="button" className="midi-controller-button" onClick={() => setAssignTarget(null)}>{t('OK')}</button>
      </div>
    );
  }
  if (learnTarget) {
    return (
      <div className="midi-controller-banner is-accent">
        <span>{describeMIDILearnTarget(learnTarget)}: touch a control, or click one here and choose Assign.</span>
        <button type="button" className="midi-controller-button" onClick={() => cancelLearning()}>{t('Cancel')}</button>
      </div>
    );
  }
  return null;
}

export function MIDICalibrationBanner({ calibration }: { calibration: MIDIControllerCalibrationApi }) {
  if (!calibration.active || !calibration.current) return null;
  const { current, conflict } = calibration;
  if (conflict) {
    return (
      <div className="midi-controller-banner is-warning">
        <span>
          {formatMIDIControlMessage(conflict.message)} is what <strong>{conflict.owner.name}</strong> sends.
          Use it for <strong>{current.name}</strong> anyway?
        </span>
        <span className="midi-controller-banner-actions">
          <button type="button" className="midi-controller-button" onClick={calibration.dismissConflict}>{t('Ignore')}</button>
          <button type="button" className="midi-controller-button midi-controller-button--primary" onClick={calibration.confirmConflict}>{t('Use anyway')}</button>
        </span>
      </div>
    );
  }
  return (
    <div className="midi-controller-banner is-calibrating">
      <span>
        {calibration.single ? 'Re-learn: ' : `Re-learn ${calibration.index + 1}/${calibration.total}: `}
        touch <strong>{current.name}</strong> once
        <span className="midi-controller-muted"> · now {formatMIDIControlMessage(current.message)} · SEND ALL is ignored</span>
      </span>
      <span className="midi-controller-banner-actions">
        {!calibration.single && (
          <>
            <button type="button" className="midi-controller-button" onClick={calibration.back} disabled={calibration.index === 0}>{t('Back')}</button>
            <button type="button" className="midi-controller-button" onClick={calibration.skip}>{t('Skip')}</button>
          </>
        )}
        <button type="button" className="midi-controller-button midi-controller-button--primary" onClick={calibration.stop}>{t('Done')}</button>
      </span>
    </div>
  );
}

/** Knobs and faders show "?" until their first value arrives; this says how to read them all. */
export function MIDIPositionSyncHint({ profile, source }: { profile: MIDIControllerProfile; source: MIDIControllerLiveSource }) {
  const keys = profile.controls.flatMap((control) => (
    control.kind !== 'button' && control.message ? [getMIDIMessageKey(control.message)] : []
  ));
  const unknown = useMIDIUnknownCount(source, keys);
  if (!profile.syncHint || unknown === 0) return null;
  return (
    <div className="midi-controller-banner is-hint">
      <span>
        <strong>?</strong> = position unknown ({unknown} of {keys.length}). {profile.syncHint}
      </span>
    </div>
  );
}

/** Explains the ring around the selected control and what it is for. */
export function MIDISelectionBar({ profileId, onDetails }: { profileId: string; onDetails?: () => void }) {
  const selectedControl = useMIDIControllerStore((state) => state.selectedControl);
  const selectControl = useMIDIControllerStore((state) => state.selectControl);
  if (!selectedControl?.message || selectedControl.profileId !== profileId) return null;
  return (
    <div className="midi-controller-selection">
      <span>
        <span className="midi-controller-selection-ring" aria-hidden="true" />
        Selected: <strong>{selectedControl.controlName}</strong> ({formatMIDIControlMessage(selectedControl.message)}).
        <span className="midi-controller-muted"> Right-click a parameter name in Properties → Assign to {selectedControl.controlName}.</span>
      </span>
      <span className="midi-controller-banner-actions">
        {onDetails && <button type="button" className="midi-controller-button" onClick={onDetails}>{t('Details…')}</button>}
        <button type="button" className="midi-controller-icon-button" onClick={() => selectControl(null)} aria-label={t('Clear selection')} title={t('Clear selection')}>×</button>
      </span>
    </div>
  );
}
