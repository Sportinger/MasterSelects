import { useRef, useState, type InputHTMLAttributes, type KeyboardEvent } from 'react';

type NativeNumberInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max'
>;

export interface CommittedNumberInputProps extends NativeNumberInputProps {
  value: number | undefined;
  min: number;
  max: number;
  /** Called with a value inside [min, max]: while typing for complete in-range numbers, on Enter or blur clamped. */
  onCommit: (value: number) => void;
  /** Called when the field is emptied and confirmed. Without it an empty field returns to the stored value. */
  onClear?: () => void;
}

const formatValue = (value: number | undefined): string => (
  value === undefined || !Number.isFinite(value) ? '' : String(value)
);

/**
 * A native number field that keeps what is typed as a draft. A controlled `Number(event.value)` field turns the
 * lone "-" of "-16" into 0, the store clamps that to the range, and the next digits land on the clamped value
 * (Target LUFS: "-16" became -36, A23). Here only a complete in-range number is applied while typing; Enter or
 * blur applies the draft clamped to the range, an empty draft clears (onClear) or returns, Escape restores the value the field had when it was focused.
 */
export function CommittedNumberInput({
  value,
  min,
  max,
  onCommit,
  onClear,
  onBlur,
  onFocus,
  onKeyDown,
  ...inputProps
}: CommittedNumberInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelledRef = useRef(false);
  const valueAtFocusRef = useRef<number | undefined>(value);

  /** Applies the typed text and returns what the field shows afterwards. */
  const finish = (text: string): string => {
    const trimmed = text.trim();
    if (trimmed === '') {
      if (!onClear) return formatValue(value);
      if (value !== undefined) onClear();
      return '';
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return formatValue(value);
    const clamped = Math.min(max, Math.max(min, parsed));
    if (clamped !== value) onCommit(clamped);
    return formatValue(clamped);
  };

  return (
    <input
      {...inputProps}
      data-own-escape=""
      type="number"
      min={min}
      max={max}
      value={draft ?? formatValue(value)}
      onFocus={(event) => {
        cancelledRef.current = false;
        valueAtFocusRef.current = value;
        setDraft(formatValue(value));
        onFocus?.(event);
      }}
      onChange={(event) => {
        const text = event.currentTarget.value;
        setDraft(text);
        const parsed = text.trim() === '' ? Number.NaN : Number(text);
        if (Number.isFinite(parsed) && parsed >= min && parsed <= max && parsed !== value) onCommit(parsed);
      }}
      onBlur={(event) => {
        // Unfinished text ("-", "1e") reads as "" in a number field: that must not clear the value.
        if (!cancelledRef.current && !event.currentTarget.validity.badInput) finish(event.currentTarget.value);
        cancelledRef.current = false;
        setDraft(null);
        onBlur?.(event);
      }}
      onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
        onKeyDown?.(event);
        if (event.defaultPrevented) return;
        if (event.key === 'Enter') {
          event.preventDefault();
          if (event.currentTarget.validity.badInput) { setDraft(formatValue(value)); return; }
          const shown = finish(event.currentTarget.value);
          setDraft(shown);
          // Enter confirms: a later Escape returns to this value, not to the one before the edit.
          const parsed = shown === '' ? undefined : Number(shown);
          valueAtFocusRef.current = parsed;
        } else if (event.key === 'Escape') {
          event.preventDefault();
          // Escape belongs to this field, not to the window around it.
          event.stopPropagation();
          cancelledRef.current = true;
          // Values applied while typing are taken back too.
          const before = valueAtFocusRef.current;
          if (before !== value) {
            if (before === undefined) onClear?.();
            else onCommit(before);
          }
          event.currentTarget.blur();
        }
      }}
    />
  );
}
