// MIDI Controller view: the physical controller as a picture, and on every knob, fader and
// button what it drives, moving live. Click a control for its targets, Assign and calibration.
// Shown as its own panel and as the Controller section at the top of the MIDI Mapping panel,
// where a click on a control scrolls to its mapping cards instead.
// Docs: docs/Features/MIDI-Controller-Panel.md

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useMIDIControllerStore } from '../../../stores/midiControllerStore';
import { Logger } from '../../../services/logger';
import type { MIDIInputMonitorEvent } from '../../../services/midi/midiInputMonitor';
import { MIDI_SYNTHETIC_SOURCE_ID } from '../../../services/midi/midiInputMonitor';
import { midiControllerBackgroundManager } from '../../../services/midi/controller/midiControllerBackground';
import { getMIDIControllerLedStates, subscribeMIDIControllerLedStates } from '../../../services/midi/controller/midiControllerLedSync';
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
import { MIDIControllerFoldHeader } from './MIDIControllerFoldHeader';
import { useMIDIControllerCalibration } from './useMIDIControllerCalibration';
import { useMIDIControllerLiveSource } from './useMIDIControllerLive';
import { useMIDIControllerModel } from './useMIDIControllerModel';
import './MIDIControllerPanel.css';
import { plural, t } from '../../../i18n';

const log = Logger.create('MIDIControllerPanel');

/** How long the mapping cards of a clicked control stay highlighted. */
const LINKED_CARDS_MS = 4000;

/** Scroll the first mapping card of a control into view (MIDI Mapping panel). */
function revealMappingCards(from: HTMLElement | null, mappingIds: readonly string[]): void {
  const panel = from?.closest('.midi-mapping-panel');
  if (!panel || mappingIds.length === 0) return;
  const escape = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape : (value: string) => value.replace(/"/gu, '\\"');
  const card = panel.querySelector<HTMLElement>(`[data-midi-mapping-id="${escape(mappingIds[0])}"]`);
  card?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

interface PopoverState {
  controlId: string;
  anchor: { left: number; top: number; width: number; height: number };
  container: { width: number; height: number };
}

export type MIDIControllerViewMode = 'panel' | 'section';

/** The standalone panel: the fold header, then the picture (folded state remembered). */
export function MIDIControllerPanel() {
  const open = useMIDIControllerStore((state) => state.panelPictureOpen);
  const setOpen = useMIDIControllerStore((state) => state.setPanelPictureOpen);
  return (
    <div className={`midi-controller-standalone${open ? ' is-open' : ''}`}>
      <MIDIControllerFoldHeader open={open} onToggle={() => setOpen(!open)} />
      {open && <MIDIControllerView mode="panel" />}
    </div>
  );
}

export function MIDIControllerView({ mode }: { mode: MIDIControllerViewMode }) {
  const model = useMIDIControllerModel();
  const { profile, deviceName, displays } = model;
  const selectedControl = useMIDIControllerStore((state) => state.selectedControl);
  const selectControl = useMIDIControllerStore((state) => state.selectControl);
  const setLastDeviceName = useMIDIControllerStore((state) => state.setLastDeviceName);
  const addLearnedMessage = useMIDIControllerStore((state) => state.addLearnedMessage);
  const backgroundMode = useMIDIControllerStore((state) => state.backgroundModes[model.profileId]);
  const setBackgroundMode = useMIDIControllerStore((state) => state.setBackgroundMode);
  const setCustomLabel = useMIDIControllerStore((state) => state.setCustomLabel);
  const calibratedCount = useMIDIControllerStore((state) => Object.keys(state.calibrations[model.profileId] ?? {}).length);
  const calibrationOverrides = useMIDIControllerStore((state) => state.calibrations[model.profileId]);
  const customLabels = useMIDIControllerStore((state) => state.customLabels[model.profileId]);
  const hoveredMappingId = useMIDIControllerStore((state) => state.hoveredMappingId);
  const setLinkedMappingIds = useMIDIControllerStore((state) => state.setLinkedMappingIds);
  const background = useSyncExternalStore(midiControllerBackgroundManager.subscribe, midiControllerBackgroundManager.getSnapshot);
  const calibration = useMIDIControllerCalibration(profile);
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const linkedTimer = useRef<number | null>(null);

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

  // Button lights: the app-wide LED sync decides them (midiControllerLedSync); the picture mirrors it.
  const hasLeds = profile.controls.some((control) => control.led);
  const ledStates = useSyncExternalStore(subscribeMIDIControllerLedStates, getMIDIControllerLedStates);

  // A mapping card under the pointer lights up its control.
  const linkedControlId = useMemo(() => {
    if (!hoveredMappingId) return null;
    for (const [controlId, display] of displays) {
      if (display.targets.some((target) => target.entry.id === hoveredMappingId)) return controlId;
    }
    return null;
  }, [displays, hoveredMappingId]);

  useEffect(() => () => {
    if (linkedTimer.current !== null) window.clearTimeout(linkedTimer.current);
    setLinkedMappingIds([]);
  }, [setLinkedMappingIds]);

  const showPopover = useCallback((control: MIDIControllerControl, rect: DOMRect) => {
    const body = bodyRef.current?.getBoundingClientRect();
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
  }, []);

  const openControl = useCallback((control: MIDIControllerControl, rect: DOMRect) => {
    selectControl({ profileId: profile.id, controlId: control.id, controlName: control.name, message: control.message });
    const mappingIds = displays.get(control.id)?.targets.map((target) => target.entry.id) ?? [];
    if (mode === 'section' && mappingIds.length > 0) {
      // In the MIDI Mapping panel the cards below are the details: scroll to them.
      setPopover(null);
      setLinkedMappingIds(mappingIds);
      revealMappingCards(bodyRef.current, mappingIds);
      if (linkedTimer.current !== null) window.clearTimeout(linkedTimer.current);
      linkedTimer.current = window.setTimeout(() => {
        linkedTimer.current = null;
        setLinkedMappingIds([]);
      }, LINKED_CARDS_MS);
      return;
    }
    showPopover(control, rect);
  }, [displays, mode, profile.id, selectControl, setLinkedMappingIds, showPopover]);

  const openSelectedDetails = useCallback(() => {
    if (!selectedControl) return;
    const control = profile.controls.find((candidate) => candidate.id === selectedControl.controlId);
    const element = bodyRef.current?.querySelector(`[data-control-id="${selectedControl.controlId}"]`);
    if (control && element) showPopover(control, element.getBoundingClientRect());
  }, [profile.controls, selectedControl, showPopover]);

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
      setExportError(t('The assignment plan could not be created.'));
    });
  };

  return (
    <div className={`midi-controller-panel is-${mode}`}>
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
          <span>{t('{device} is not connected. Plug it in; the picture keeps its assignments.', { device: deviceName ?? '' })}</span>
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
            linkedControlId={linkedControlId}
            customLabels={customLabels}
            ledStates={ledStates}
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
            key={popoverDisplay.control.id}
            display={popoverDisplay}
            liveSource={liveSource}
            anchor={popover.anchor}
            container={popover.container}
            calibrated={Boolean(calibrationOverrides?.[popoverDisplay.control.id])}
            canCalibrate={profile.layout === 'device' && Boolean(popoverDisplay.control.message || calibrationOverrides?.[popoverDisplay.control.id])}
            customLabel={customLabels?.[popoverDisplay.control.id] ?? ''}
            onCustomLabelChange={(label) => setCustomLabel(profile.id, popoverDisplay.control.id, label)}
            onRecalibrate={() => {
              setPopover(null);
              calibration.startSingle(popoverDisplay.control.id);
            }}
            onResetCalibration={() => calibration.resetControl(popoverDisplay.control.id)}
            onClose={closePopover}
          />
        )}
      </div>
      {!popover && <MIDISelectionBar profileId={profile.id} onDetails={mode === 'section' ? openSelectedDetails : undefined} />}
      {mode === 'panel' && model.unmatched.length > 0 && (
        <details className="midi-controller-unmatched">
          <summary>{plural(
            model.unmatched.length,
            '{count} assignment on messages this controller does not send',
            '{count} assignments on messages this controller does not send',
          )}</summary>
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
