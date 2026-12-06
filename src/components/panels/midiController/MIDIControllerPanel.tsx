// MIDI Controller panel: the physical controller as a picture, and on every knob, fader and
// button what it drives, moving live. Click a control for its targets, Assign and calibration.
// Docs: docs/Features/MIDI-Controller-Panel.md

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useMIDIControllerStore } from '../../../stores/midiControllerStore';
import { Logger } from '../../../services/logger';
import type { MIDIInputMonitorEvent } from '../../../services/midi/midiInputMonitor';
import { MIDI_SYNTHETIC_SOURCE_ID } from '../../../services/midi/midiInputMonitor';
import { midiControllerBackgroundManager } from '../../../services/midi/controller/midiControllerBackground';
import { resetMIDIControllerLedCache, syncMIDIControllerLeds } from '../../../services/midi/controller/midiControllerLeds';
import {
  getMIDIMessageKey,
  GENERIC_PROFILE_ID,
  type MIDIControllerControl,
} from '../../../services/midi/controller/midiControllerProfiles';
import '../../../services/midi/controller/midiControllerAssign';
import {
  MIDIAssignBanner,
  MIDICalibrationBanner,
  MIDIEnableBanner,
  MIDIPositionSyncHint,
  MIDISelectionBar,
} from './MIDIControllerBanners';
import { MIDIControllerGrid } from './MIDIControllerGrid';
import { MIDIControllerSurface } from './MIDIControllerSurface';
import { MIDIControllerToolbar } from './MIDIControllerToolbar';
import { MIDIControlPopover } from './MIDIControlPopover';
import { downloadMIDIControllerPlan, printMIDIControllerPlan } from './midiControllerPlanExport';
import { useMIDIControllerCalibration } from './useMIDIControllerCalibration';
import { useMIDIControllerLiveSource } from './useMIDIControllerLive';
import { useMIDIControllerModel } from './useMIDIControllerModel';
import './MIDIControllerPanel.css';

const log = Logger.create('MIDIControllerPanel');

interface PopoverState {
  controlId: string;
  anchor: { left: number; top: number; width: number; height: number };
  container: { width: number; height: number };
}

export function MIDIControllerPanel() {
  const model = useMIDIControllerModel();
  const { profile, deviceName, displays } = model;
  const selectedControl = useMIDIControllerStore((state) => state.selectedControl);
  const selectControl = useMIDIControllerStore((state) => state.selectControl);
  const setLastDeviceName = useMIDIControllerStore((state) => state.setLastDeviceName);
  const addLearnedMessage = useMIDIControllerStore((state) => state.addLearnedMessage);
  const backgroundMode = useMIDIControllerStore((state) => state.backgroundModes[model.profileId]);
  const setBackgroundMode = useMIDIControllerStore((state) => state.setBackgroundMode);
  const ledsEnabled = useMIDIControllerStore((state) => state.ledsEnabled);
  const calibratedCount = useMIDIControllerStore((state) => Object.keys(state.calibrations[model.profileId] ?? {}).length);
  const calibrationOverrides = useMIDIControllerStore((state) => state.calibrations[model.profileId]);
  const background = useSyncExternalStore(midiControllerBackgroundManager.subscribe, midiControllerBackgroundManager.getSnapshot);
  const calibration = useMIDIControllerCalibration(profile);
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  const photoUrl = background.urls[model.profileId] ?? null;
  const photoShown = Boolean(photoUrl) && backgroundMode !== 'drawing';
  const backgroundUrl = photoShown ? photoUrl : null;

  useEffect(() => {
    if (model.connection === 'connected' && deviceName) setLastDeviceName(deviceName);
  }, [deviceName, model.connection, setLastDeviceName]);

  // Generic profile: every CC or note that arrives from the device gets a cell.
  const knownKeys = useRef(new Set<string>());
  useEffect(() => {
    knownKeys.current = new Set(profile.controls.flatMap((control) => (control.message ? [getMIDIMessageKey(control.message)] : [])));
  }, [profile]);
  const handleEvent = useCallback((event: MIDIInputMonitorEvent) => {
    if (calibration.capture(event)) return;
    if (model.profileId !== GENERIC_PROFILE_ID || !deviceName || event.sourceId === MIDI_SYNTHETIC_SOURCE_ID) return;
    if (event.kind === 'note-off' || knownKeys.current.has(event.key)) return;
    knownKeys.current.add(event.key);
    addLearnedMessage(deviceName, event.message);
  }, [addLearnedMessage, calibration, deviceName, model.profileId]);
  const liveSource = useMIDIControllerLiveSource(model.deviceIds, handleEvent);

  // Button LEDs follow the assignments.
  const hasLeds = profile.controls.some((control) => control.led);
  const ledStates = useMemo(() => profile.controls.flatMap((control) => (
    control.led && control.message?.type === 'note'
      ? [{ message: control.message, on: ledsEnabled && Boolean(displays.get(control.id)?.summary) }]
      : []
  )), [displays, ledsEnabled, profile]);
  useEffect(() => {
    resetMIDIControllerLedCache();
  }, [model.deviceIds]);
  useEffect(() => {
    if (!hasLeds || model.connection !== 'connected' || !deviceName) return;
    void syncMIDIControllerLeds(deviceName, ledStates);
  }, [deviceName, hasLeds, ledStates, model.connection, model.deviceIds]);

  const openControl = useCallback((control: MIDIControllerControl, rect: DOMRect) => {
    const body = bodyRef.current?.getBoundingClientRect();
    selectControl({ profileId: profile.id, controlId: control.id, controlName: control.name, message: control.message });
    setPopover({
      controlId: control.id,
      anchor: {
        left: rect.left - (body?.left ?? 0),
        top: rect.top - (body?.top ?? 0),
        width: rect.width,
        height: rect.height,
      },
      container: { width: body?.width ?? 400, height: body?.height ?? 300 },
    });
  }, [profile.id, selectControl]);

  // The selected control follows calibration changes (its message may have changed).
  useEffect(() => {
    if (!selectedControl || selectedControl.profileId !== profile.id) return;
    const control = profile.controls.find((candidate) => candidate.id === selectedControl.controlId);
    if (!control) {
      selectControl(null);
      return;
    }
    const sameMessage = JSON.stringify(control.message) === JSON.stringify(selectedControl.message);
    if (!sameMessage) selectControl({ ...selectedControl, message: control.message });
  }, [profile, selectControl, selectedControl]);

  const closePopover = useCallback(() => setPopover(null), []);
  const popoverDisplay = popover ? displays.get(popover.controlId) : undefined;

  const planInput = () => ({
    profile,
    displays,
    unmatched: model.unmatched,
    backgroundUrl,
    deviceName,
  });
  const runExport = (action: typeof downloadMIDIControllerPlan) => {
    setExportError(null);
    action(planInput()).catch((error: unknown) => {
      log.warn('Assignment plan export failed', { error: String(error) });
      setExportError('The assignment plan could not be created.');
    });
  };

  return (
    <div className="midi-controller-panel">
      <MIDIControllerToolbar
        model={model}
        hasPhoto={Boolean(photoUrl)}
        photoShown={photoShown}
        photoPersistence={background.persistence}
        hasLeds={hasLeds}
        calibrationActive={calibration.active}
        calibratedCount={calibratedCount}
        onStartCalibration={() => {
          setPopover(null);
          calibration.start();
        }}
        onResetCalibration={calibration.resetAll}
        onChoosePhoto={(file) => {
          setBackgroundMode(model.profileId, 'photo');
          void midiControllerBackgroundManager.setBackground(model.profileId, file);
        }}
        onShowPhoto={(shown) => setBackgroundMode(model.profileId, shown ? 'photo' : 'drawing')}
        onRemovePhoto={() => void midiControllerBackgroundManager.removeBackground(model.profileId)}
        onSavePlan={() => runExport(downloadMIDIControllerPlan)}
        onPrintPlan={() => runExport(printMIDIControllerPlan)}
      />
      {model.connection === 'midi-off' && <MIDIEnableBanner />}
      {model.connection === 'disconnected' && (
        <div className="midi-controller-banner">
          <span>{deviceName} is not connected. Plug it in; the picture keeps its assignments.</span>
        </div>
      )}
      <MIDIAssignBanner />
      <MIDICalibrationBanner calibration={calibration} />
      {model.connection === 'connected' && profile.layout === 'device' && !calibration.active && (
        <MIDIPositionSyncHint profile={profile} source={liveSource} />
      )}
      {(background.error || exportError) && (
        <div className="midi-controller-banner is-warning"><span>{background.error ?? exportError}</span></div>
      )}
      <div
        className="midi-controller-body"
        ref={bodyRef}
        onMouseDown={() => {
          if (popover) setPopover(null);
        }}
      >
        {profile.layout === 'device' ? (
          <MIDIControllerSurface
            profile={profile}
            displays={displays}
            live={liveSource}
            backgroundUrl={backgroundUrl}
            variant="panel"
            selectedControlId={selectedControl?.profileId === profile.id ? selectedControl.controlId : null}
            highlightControlId={calibration.current?.id ?? null}
            ledsLit={ledsEnabled}
            onControlClick={openControl}
          />
        ) : (
          <MIDIControllerGrid
            profile={profile}
            displays={displays}
            live={liveSource}
            selectedControlId={selectedControl?.profileId === profile.id ? selectedControl.controlId : null}
            highlightControlId={calibration.current?.id ?? null}
            onControlClick={openControl}
          />
        )}
        {popover && popoverDisplay && (
          <MIDIControlPopover
            display={popoverDisplay}
            liveSource={liveSource}
            anchor={popover.anchor}
            container={popover.container}
            calibrated={Boolean(calibrationOverrides?.[popoverDisplay.control.id])}
            canCalibrate={profile.layout === 'device' && Boolean(popoverDisplay.control.message || calibrationOverrides?.[popoverDisplay.control.id])}
            onRecalibrate={() => {
              setPopover(null);
              calibration.startSingle(popoverDisplay.control.id);
            }}
            onResetCalibration={() => calibration.resetControl(popoverDisplay.control.id)}
            onClose={closePopover}
          />
        )}
      </div>
      {!popover && <MIDISelectionBar profileId={profile.id} />}
      {model.unmatched.length > 0 && (
        <details className="midi-controller-unmatched">
          <summary>{model.unmatched.length} assignment{model.unmatched.length === 1 ? '' : 's'} on messages this controller does not send</summary>
          <ul>
            {model.unmatched.map(({ entry, label }) => (
              <li key={entry.id}><span className="midi-controller-muted">{entry.bindingLabel}</span> {label.full}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
