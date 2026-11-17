import { useState } from 'react';
import { ResolveInspectorRow } from './resolveInspector/ResolveInspectorPrimitives';

/**
 * A name field in the inspector row style. It commits when the field is left or Enter is pressed, not
 * on every key, because a shared grade copies each change to every clip that shares it. Key it by the
 * name so an outside rename resets the draft.
 */
export function InspectorNameRow({ label, ariaLabel, name, disabled, onCommit }: {
  label: string; ariaLabel: string; name: string; disabled?: boolean; onCommit: (name: string) => void;
}) {
  const [draft, setDraft] = useState(name);
  const commit = () => { const next = draft.trim(); if (next && next !== name) onCommit(next); else setDraft(name); };
  return (
    <ResolveInspectorRow label={label} disabled={disabled}>
      <input className="resolve-inspector-text-input" aria-label={ariaLabel} value={draft} disabled={disabled}
        onChange={event => setDraft(event.currentTarget.value)} onBlur={commit}
        onKeyDown={event => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') { setDraft(name); event.currentTarget.blur(); }
        }} />
    </ResolveInspectorRow>
  );
}
