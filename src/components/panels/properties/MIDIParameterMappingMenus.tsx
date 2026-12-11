// Flyouts in a parameter's MIDI context menu (MIDIParameterLabel) that map it without MIDI learn:
// "Live Notes" lists every analysis and its outputs, the controller entry lists the knobs and
// faders of the connected controller with what each one drives now.

import { Fragment, type ReactNode } from 'react';
import { handleSubmenuHover, handleSubmenuLeave } from '../media/submenuPosition';
import { useLivePitchStore } from '../../../stores/livePitchStore';
import { useMIDIStore } from '../../../stores/midiStore';
import { useMIDIControllerStore } from '../../../stores/midiControllerStore';
import {
  findLiveNotesBindingSource,
  isBoundToLiveNotesOutput,
  learnParameterFromLiveNotesNote,
  LIVE_NOTES_CHROMA_OUTPUTS,
  LIVE_NOTES_MAPPABLE_OUTPUTS,
  mapParameterToLiveNotesOutput,
  taughtPartOutputs,
  type LiveNotesMappableOutput,
} from '../../../services/livePitch/liveNotesParameterMapping';
import { learnControlNumber } from '../../../services/livePitch/liveNotesMidiDevice';
import type { LivePitchAnalysisSettings } from '../../../services/livePitch/livePitchTypes';
import {
  assignParameterToMIDIControl,
  getMIDIParameterAssignGroups,
} from '../../../services/midi/controller/midiControllerAssign';
import {
  pickMIDIControllerDevice,
  type MIDIControllerControl,
} from '../../../services/midi/controller/midiControllerProfiles';
import {
  formatMIDIParameterMessageBinding,
  getMIDINoteName,
  midiParameterMessagesMatch,
  type MIDIParameterBinding,
  type MIDIParameterTarget,
} from '../../../types/midi';
import { useMIDIControllerModel } from '../midiController/useMIDIControllerModel';
import { t, msg } from '../../../i18n';

export const NO_LIVE_NOTES_TEXT = t('No Live Notes running – add one in the Live Notes panel');

interface MappingMenuProps {
  target: MIDIParameterTarget;
  binding: MIDIParameterBinding | null;
  onDone: () => void;
}

interface MenuRowProps {
  label: ReactNode;
  checked?: boolean;
  /** Dimmed: the source is switched off (choosing it switches it on). */
  off?: boolean;
  hint?: ReactNode;
  title?: string;
}

function rowClassName(base: string, { checked, off }: Pick<MenuRowProps, 'checked' | 'off'>): string {
  return [base, 'midi-mapping-row', checked && 'checked', off && 'midi-mapping-row-off'].filter(Boolean).join(' ');
}

function RowContent({ label, checked, hint }: Pick<MenuRowProps, 'label' | 'checked' | 'hint'>) {
  return (
    <>
      <span className="midi-mapping-check" aria-hidden="true">{checked ? '✓' : ''}</span>
      <span className="midi-mapping-label">{label}</span>
      {hint !== undefined && hint !== null && <span className="midi-mapping-hint">{hint}</span>}
    </>
  );
}

function MenuRow({ onSelect, ...row }: MenuRowProps & { onSelect: () => void }) {
  return (
    <div className={rowClassName('context-menu-item', row)} title={row.title} onClick={onSelect}>
      <RowContent {...row} />
    </div>
  );
}

/**
 * Open a flyout (shared helper: fixed position, flips at the viewport edge). A flyout whose parent
 * flyout opened to the left keeps going left, so a deep flyout never covers the menu it came from.
 */
function openFlyout(event: React.MouseEvent<HTMLDivElement>): void {
  handleSubmenuHover(event);
  const item = event.currentTarget;
  const flyout = item.querySelector<HTMLElement>(':scope > .context-submenu');
  if (!flyout) return;
  const itemRect = item.getBoundingClientRect();
  const parentLeft = item.parentElement?.closest<HTMLElement>('.context-submenu')?.dataset.side === 'left';
  const placedRight = flyout.getBoundingClientRect().left >= itemRect.right - 1;
  if (parentLeft && placedRight && itemRect.left - flyout.offsetWidth >= 0) {
    flyout.style.left = `${itemRect.left - flyout.offsetWidth}px`;
  }
  flyout.dataset.side = flyout.getBoundingClientRect().left < itemRect.left ? 'left' : 'right';
}

function SubmenuRow({ children, ...row }: MenuRowProps & { children: ReactNode }) {
  return (
    <div
      className={rowClassName('context-menu-item has-submenu', row)}
      title={row.title}
      onMouseEnter={openFlyout}
      onMouseLeave={handleSubmenuLeave}
    >
      <RowContent {...row} />
      <span className="submenu-arrow">{'▶'}</span>
      <div className="context-submenu midi-mapping-submenu">{children}</div>
    </div>
  );
}

function offTitle(analysis: LivePitchAnalysisSettings, what: string): string {
  return t('{what} is switched off in {analysis}: choosing it switches it on', { what: t(what), analysis: analysis.label });
}

function LiveNotesAnalysisItems({ analysis, target, binding, onDone }: MappingMenuProps & { analysis: LivePitchAnalysisSettings }) {
  const choose = (output: LiveNotesMappableOutput) => {
    mapParameterToLiveNotesOutput(target, analysis.id, output);
    onDone();
  };
  // Chroma's pitch classes dim with their group; only the group says "off".
  const outputRow = (output: LiveNotesMappableOutput, offHint = true) => {
    const off = !analysis.outputs[output.output];
    const cc = learnControlNumber(output.control);
    return (
      <MenuRow
        key={output.control}
        label={t(output.label)}
        checked={isBoundToLiveNotesOutput(binding, analysis, output.control)}
        off={off}
        hint={off && offHint ? t('off') : undefined}
        title={off ? offTitle(analysis, output.label) : (output.damping
          ? t('CC {cc} on channel {channel}, damped', { cc, channel: analysis.midiChannel })
          : t('CC {cc} on channel {channel}', { cc, channel: analysis.midiChannel }))}
        onSelect={() => choose(output)}
      />
    );
  };
  const chromaOff = !analysis.outputs.chroma;
  const chromaBound = LIVE_NOTES_CHROMA_OUTPUTS.some((output) => isBoundToLiveNotesOutput(binding, analysis, output.control));
  const notesOff = !analysis.outputs.notes;
  const boundNote = binding?.message.type === 'note' && binding.message.channel === analysis.midiChannel
    ? binding.message.note
    : null;

  return (
    <>
      {analysis.taughtParts.length > 0 && (
        <>
          {taughtPartOutputs(analysis).map((output) => outputRow(output))}
          <div className="context-menu-separator" />
        </>
      )}
      {LIVE_NOTES_MAPPABLE_OUTPUTS.map((output) => (
        <Fragment key={output.control}>
          {output.separated && <div className="context-menu-separator" />}
          {outputRow(output)}
        </Fragment>
      ))}
      <SubmenuRow
        label={t('Chroma')}
        checked={chromaBound}
        off={chromaOff}
        hint={chromaOff ? t('off') : undefined}
        title={chromaOff ? offTitle(analysis, msg('Chroma')) : t('Share of one pitch class in the sound')}
      >
        {LIVE_NOTES_CHROMA_OUTPUTS.map((output) => outputRow(output, false))}
      </SubmenuRow>
      <MenuRow
        label={t('Notes: next played note')}
        checked={boundNote !== null}
        off={notesOff}
        hint={boundNote !== null ? getMIDINoteName(boundNote) : notesOff ? t('off') : undefined}
        title={notesOff
          ? offTitle(analysis, msg('Notes'))
          : t('Starts MIDI learn: the next note {analysis} hears is mapped (other MIDI keeps working)', { analysis: analysis.label })}
        onSelect={() => {
          learnParameterFromLiveNotesNote(target, analysis.id);
          onDone();
        }}
      />
    </>
  );
}

/** "Live Notes ▸": every analysis with its outputs; the bound output carries a check mark. */
export function LiveNotesMappingMenu({ target, binding, onDone }: MappingMenuProps) {
  const analyses = useLivePitchStore((state) => state.analyses);
  const runtime = useLivePitchStore((state) => state.runtime);
  const source = findLiveNotesBindingSource(binding, analyses);
  const stoppedHint = (analysis: LivePitchAnalysisSettings) =>
    (runtime[analysis.id]?.state === 'running' ? t('Ch {channel}', { channel: analysis.midiChannel }) : t('Ch {channel} · stopped', { channel: analysis.midiChannel }));

  return (
    <SubmenuRow
      label={t('Live Notes')}
      checked={source !== null}
      hint={source ? (analyses.length > 1 ? `${source.analysis.label}: ${source.label}` : source.label) : undefined}
      title={t('Map this parameter to a Live Notes output')}
    >
      {analyses.length === 0 && <div className="context-menu-item disabled">{NO_LIVE_NOTES_TEXT}</div>}
      {analyses.length === 1 && (
        <>
          <div className="context-menu-item disabled midi-mapping-heading">
            {analyses[0].label}
            <span className="midi-mapping-hint">{stoppedHint(analyses[0])}</span>
          </div>
          <LiveNotesAnalysisItems analysis={analyses[0]} target={target} binding={binding} onDone={onDone} />
        </>
      )}
      {analyses.length > 1 && analyses.map((analysis) => (
        <SubmenuRow
          key={analysis.id}
          label={analysis.label}
          checked={source?.analysis.id === analysis.id}
          hint={stoppedHint(analysis)}
        >
          <LiveNotesAnalysisItems analysis={analysis} target={target} binding={binding} onDone={onDone} />
        </SubmenuRow>
      ))}
    </SubmenuRow>
  );
}

function MIDIControllerMappingItems({ target, binding, onDone }: MappingMenuProps) {
  const model = useMIDIControllerModel();
  const groups = getMIDIParameterAssignGroups(model.profile.controls);
  if (groups.length === 0) return null;

  const boundControl = model.profile.controls.find((control) =>
    control.message && midiParameterMessagesMatch(binding?.message, control.message));
  const name = model.profile.layout === 'device' ? model.profile.name : model.deviceName ?? model.profile.name;
  const connected = model.connection === 'connected';

  const controlRow = (control: MIDIControllerControl) => {
    const summary = model.displays.get(control.id)?.summary ?? null;
    const isBound = control === boundControl;
    return (
      <MenuRow
        key={control.id}
        label={control.name}
        checked={isBound}
        hint={summary && !isBound ? summary.short : summary ? undefined : t('free')}
        title={summary ? `${control.code}: ${summary.full}` : t('{control}: nothing assigned', { control: control.code })}
        onSelect={() => {
          if (control.message) {
            assignParameterToMIDIControl(target, { controlId: control.id, controlName: control.name, message: control.message });
          }
          onDone();
        }}
      />
    );
  };

  return (
    <SubmenuRow
      label={name}
      checked={Boolean(boundControl)}
      hint={boundControl ? boundControl.code : connected ? undefined : t('not connected')}
      title={t('Map this parameter to a knob or fader of the controller')}
    >
      {groups.length === 1
        ? groups[0].controls.map(controlRow)
        : groups.map((group) => (
          <SubmenuRow
            key={group.label}
            label={group.label}
            checked={Boolean(boundControl && group.controls.includes(boundControl))}
          >
            {group.controls.map(controlRow)}
          </SubmenuRow>
        ))}
    </SubmenuRow>
  );
}

/** The controller entry, only when a hardware controller is known (the MIDI Controller panel's device). */
export function MIDIControllerMappingMenu(props: MappingMenuProps) {
  const hardwareDevices = useMIDIStore((state) => state.devices);
  const selectedDeviceName = useMIDIControllerStore((state) => state.selectedDeviceName);
  const lastDeviceName = useMIDIControllerStore((state) => state.lastDeviceName);
  const deviceName = pickMIDIControllerDevice(hardwareDevices, selectedDeviceName, lastDeviceName);
  const isVirtual = useMIDIStore((state) => state.virtualDevices.some((device) => device.name === deviceName));
  if (!deviceName || isVirtual) return null;
  return <MIDIControllerMappingItems {...props} />;
}

/** "Bound: …" in the menu, naming the Live Notes output when the binding listens to one. */
export function MIDIBoundMessageLine({ binding }: { binding: MIDIParameterBinding }) {
  const analyses = useLivePitchStore((state) => state.analyses);
  const source = findLiveNotesBindingSource(binding, analyses);
  const message = formatMIDIParameterMessageBinding(binding.message);
  const cc = binding.message.type === 'control-change' ? ` \u00B7 CC ${binding.message.control}` : '';
  return (
    <div className="context-menu-item disabled" title={message}>
      {t('Bound: {source}', { source: source ? `${source.analysis.label} \u00B7 ${source.label}${cc}` : message })}
    </div>
  );
}
