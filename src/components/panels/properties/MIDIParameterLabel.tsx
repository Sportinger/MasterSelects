import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useContextMenuPosition } from '../../../hooks/useContextMenuPosition';
import { useMIDIStore } from '../../../stores/midiStore';
import type { MIDIParameterTarget } from '../../../types/midi';
import {
  removeParameterMIDIBinding,
  startLearningParameterMIDIBinding,
  updateParameterMIDIBinding,
} from '../../../services/midi/midiBindingMutations';
import { AssignToSelectedControlMenuItem } from '../midiController/AssignToSelectedControlMenuItem';
import { MIDISensitivitySlider } from '../midiMapping/MIDISensitivitySlider';
import { LiveNotesMappingMenu, MIDIBoundMessageLine, MIDIControllerMappingMenu } from './MIDIParameterMappingMenus';
import { resolveBindingSlotComposition, selectEditorParameterBinding } from '../../../services/midi/midiSlotScope';
import { useMediaStore } from '../../../stores/mediaStore';
import { t } from '../../../i18n';

type MIDIParameterLabelElement = 'span' | 'label' | 'div' | 'h4';

interface MIDIParameterMenuState {
  x: number;
  y: number;
}

interface MIDIParameterLabelProps {
  target?: MIDIParameterTarget | null;
  children: ReactNode;
  as?: MIDIParameterLabelElement;
  className?: string;
  style?: CSSProperties;
  title?: string;
}

function formatRangeValue(value: number): string {
  if (!Number.isFinite(value)) {
    return String(value);
  }

  if (Number.isInteger(value)) {
    return String(value);
  }

  return value.toFixed(3).replace(/\.?0+$/, '');
}

export function MIDIParameterLabel({
  target,
  children,
  as = 'span',
  className,
  style,
  title,
}: MIDIParameterLabelProps) {
  const [menu, setMenu] = useState<MIDIParameterMenuState | null>(null);
  // The slot knob of the composition the editor shows comes first (docs/Features/Slot-Grid.md).
  const editorCompositionId = useMediaStore((state) => state.activeCompositionId ?? null);
  const binding = useMIDIStore((state) =>
    (target ? selectEditorParameterBinding(state.parameterBindings, target, editorCompositionId) : null));
  const learnTarget = useMIDIStore((state) => state.learnTarget);
  const cancelLearning = useMIDIStore((state) => state.cancelLearning);
  const { menuRef, adjustedPosition } = useContextMenuPosition(menu);

  const isLearningThisParameter = Boolean(
    target &&
    learnTarget?.kind === 'parameter' &&
    learnTarget.clipId === target.clipId &&
    learnTarget.property === target.property,
  );

  useEffect(() => {
    if (!menu) {
      return;
    }

    const handleClickOutside = () => setMenu(null);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenu(null);
      }
    };

    const timeoutId = window.setTimeout(() => {
      window.addEventListener('click', handleClickOutside);
    }, 0);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(timeoutId);
      window.removeEventListener('click', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menu]);

  const handleContextMenu = (event: React.MouseEvent) => {
    if (!target) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    setMenu({ x: event.clientX, y: event.clientY });
  };

  const labelClassName = ['midi-parameter-label', className].filter(Boolean).join(' ');
  const labelTitle = target
    ? title ?? t('Right-click for MIDI')
    : title;

  const labelProps = {
    className: labelClassName,
    style,
    title: labelTitle,
    onContextMenu: handleContextMenu,
  };

  let labelElement: ReactNode;
  switch (as) {
    case 'label':
      labelElement = <label {...labelProps}>{children}</label>;
      break;
    case 'div':
      labelElement = <div {...labelProps}>{children}</div>;
      break;
    case 'h4':
      labelElement = <h4 {...labelProps}>{children}</h4>;
      break;
    default:
      labelElement = <span {...labelProps}>{children}</span>;
      break;
  }

  const hasRange =
    target &&
    typeof target.min === 'number' &&
    typeof target.max === 'number' &&
    Number.isFinite(target.min) &&
    Number.isFinite(target.max);

  const menuElement = menu && target && typeof document !== 'undefined'
    ? createPortal(
        <div
          ref={menuRef}
          className="timeline-context-menu midi-parameter-menu"
          style={{
            position: 'fixed',
            left: adjustedPosition?.x ?? menu.x,
            top: adjustedPosition?.y ?? menu.y,
            zIndex: 10000,
          }}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
        >
          <div
            className="context-menu-item"
            onClick={() => {
              startLearningParameterMIDIBinding(target);
              setMenu(null);
            }}
          >
            {isLearningThisParameter ? t('Restart MIDI Learn') : t('Learn MIDI')}
          </div>
          <AssignToSelectedControlMenuItem target={target} onDone={() => setMenu(null)} />
          <LiveNotesMappingMenu target={target} binding={binding} onDone={() => setMenu(null)} />
          <MIDIControllerMappingMenu target={target} binding={binding} onDone={() => setMenu(null)} />

          {isLearningThisParameter && (
            <div
              className="context-menu-item"
              onClick={() => {
                cancelLearning();
                setMenu(null);
              }}
            >
              {t('Cancel MIDI Learn')}
            </div>
          )}

          {(binding || hasRange) && <div className="context-menu-separator" />}

          {binding && (
            <>
              <MIDIBoundMessageLine binding={binding} />
              <MIDISensitivitySlider key={binding.id} binding={binding} />
              <MIDISlotScopeMenuItems bindingId={binding.id} onDone={() => setMenu(null)} />
              <div
                className="context-menu-item"
                onClick={() => {
                  removeParameterMIDIBinding(binding.id);
                  if (isLearningThisParameter) {
                    cancelLearning();
                  }
                  setMenu(null);
                }}
              >
                {t('Clear MIDI Binding')}
              </div>
            </>
          )}

          {hasRange && (
            <div className="context-menu-item disabled">
              {t('Range: {min} to {max}', { min: formatRangeValue(target.min!), max: formatRangeValue(target.max!) })}
            </div>
          )}
        </div>,
        document.body,
      )
    : null;

  return (
    <>
      {labelElement}
      {menuElement}
    </>
  );
}

/** Scope and pickup of a bound parameter (docs/Features/Slot-Grid.md, "Knobs Per Slot"). */
function MIDISlotScopeMenuItems({ bindingId, onDone }: { bindingId: string; onDone: () => void }) {
  const binding = useMIDIStore((state) => state.parameterBindings[bindingId]);
  const slotCompositionId = binding ? resolveBindingSlotComposition(binding) : null;
  const slotName = useMediaStore((state) =>
    slotCompositionId ? state.compositions.find((comp) => comp.id === slotCompositionId)?.name ?? 'slot' : null);
  if (!binding) return null;
  const isCC = binding.message.type === 'control-change';
  return (
    <>
      {slotCompositionId && (
        <div
          className="context-menu-item"
          onClick={() => {
            updateParameterMIDIBinding(binding.id, { slotScope: binding.slotScope ? undefined : slotCompositionId });
            onDone();
          }}
        >
          {binding.slotScope ? '\u2713 ' : ''}{t('Only while slot "{slot}" is focused', { slot: slotName ?? '' })}
        </div>
      )}
      {isCC && (
        <div
          className="context-menu-item"
          onClick={() => {
            updateParameterMIDIBinding(binding.id, { pickup: binding.pickup ? undefined : true });
            onDone();
          }}
        >
          {binding.pickup ? '\u2713 ' : ''}{t('Pickup (soft takeover)')}
        </div>
      )}
    </>
  );
}
