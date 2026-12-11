import type { ComponentProps, ReactNode } from 'react';
import { getEffectiveEditableDraggableNumberSettings, useEditableDraggableNumberSettingsRevision } from '../../../common/EditableDraggableNumberSettings';
import { LabeledValue } from '../LabeledValue';
import { HandleOnlyRange } from '../transformTab/HandleOnlyRange';
import { usePairedDragDraft } from '../../../common/usePairedDragDraft';
import { ResolveInspectorIconButton, ResolveInspectorRow, ResolveResetIcon } from './ResolveInspectorPrimitives';
import './ResolveInspector.css';
import './ResolveInspectorNarrow.css';
import { useInspectorHistoryBatch } from './useInspectorHistoryBatch';
import { t } from '../../../../i18n';

interface ResolveInspectorNumberRowProps {
  label: string;
  suffix?: string;
  decimals?: number;
  sensitivity?: number;
  /** The most one pixel of field drag may change the value (see EditableDraggableNumber). */
  maxDragStep?: number;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  onCommit?: ComponentProps<typeof LabeledValue>['onCommit'];
  keyframeToggle?: ReactNode;
  actions?: ReactNode;
  ariaLabel?: string;
  value: number;
  defaultValue: number;
  min: number;
  max: number;
  step: number;
  /** Optional wider range for numeric entry than the slider. */
  numberMin?: number;
  numberMax?: number;
  hardMin?: number;
  hardMax?: number;
  disabled?: boolean;
  /** Row tooltip, e.g. why a disabled row has no effect. */
  title?: string;
  persistenceKey?: string;
  /** MIDI learn / guided target of the numeric field. */
  midiTarget?: ComponentProps<typeof LabeledValue>['midiTarget'];
  onChange: (value: number) => void;
  onReset?: (value: number) => void;
}

/** Transform-style slider, editable field and reset action for effect inspectors. */
export function ResolveInspectorNumberRow({
  label, ariaLabel = label, value, defaultValue, min, max, step, disabled = false, title,
  persistenceKey, onChange, onReset, keyframeToggle, actions, suffix, decimals, sensitivity = 2, maxDragStep,
  onDragStart, onDragEnd, onCommit, numberMin = min, numberMax = max, hardMin = -Infinity, hardMax = Infinity, midiTarget,
}: ResolveInspectorNumberRowProps) {
  const drag = useInspectorHistoryBatch(label, onDragStart, onDragEnd);
  // Slider and field show the same drag sample in the same paint (no one-frame lag of the partner).
  const [shownValue, onDraftChange] = usePairedDragDraft(value);
  useEditableDraggableNumberSettingsRevision(persistenceKey);
  const range = getEffectiveEditableDraggableNumberSettings({ persistenceKey, min, max, defaultValue });
  const effectiveMin = Math.max(hardMin, Math.min(hardMax, range.min ?? min));
  const effectiveMax = Math.max(effectiveMin, Math.min(hardMax, range.max ?? max));
  const change = (next: number) => {
    if (Number.isFinite(next)) onChange(Math.max(hardMin, Math.min(hardMax, next)));
  };
  return <ResolveInspectorRow label={label} midiTarget={midiTarget} disabled={disabled} title={title} className={actions ? 'resolve-inspector-row--extra-action' : undefined} actions={<>
    {actions}
    {keyframeToggle}
    <ResolveInspectorIconButton ariaLabel={t('Reset {label}', { label })} className="resolve-inspector-reset-button"
      disabled={disabled} onClick={() => { (onReset ?? change)(range.defaultValue ?? defaultValue); onCommit?.('reset'); }}><ResolveResetIcon /></ResolveInspectorIconButton>
  </>}>
    <div className="resolve-inspector-slider-value">
      <HandleOnlyRange aria-label={t('{label} slider', { label: ariaLabel })} value={shownValue} min={effectiveMin} max={effectiveMax}
        step={step} disabled={disabled} onChange={change} onDraftChange={onDraftChange} onDragStart={drag.begin}
        onDragEnd={() => { drag.end(); onCommit?.('drag'); }} />
      <LabeledValue label="" ariaLabel={ariaLabel} className="resolve-inspector-field resolve-inspector-field--plain"
        value={shownValue} defaultValue={defaultValue} min={numberMin} max={numberMax} decimals={decimals ?? (step >= 1 ? 0 : 3)} suffix={suffix}
        sensitivity={sensitivity} maxDragStep={maxDragStep} onDraftChange={onDraftChange} onDragStart={drag.begin} onDragEnd={drag.end} onCommit={onCommit} touchDragAxis="horizontal" disabled={disabled} persistenceKey={persistenceKey}
        midiTarget={midiTarget}
        onChange={change} />
    </div>
  </ResolveInspectorRow>;
}
