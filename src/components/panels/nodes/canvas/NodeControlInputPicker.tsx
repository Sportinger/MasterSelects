import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { NodeGraphNode } from '../../../../types/nodeGraph';
import { exposeParameterSourceInputs, resetParameterSourceInputs } from '../../../../services/parameterSources/parameterSourceActions';
import { getNodePortStartY, nodePortRowHeight } from './canvasGeometry';
import { t } from '../../../../i18n';
import { nodeText } from '../nodeText';

export function NodeControlInputPicker({ clipId, node }: { clipId?: string; node: NodeGraphNode }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const available = useMemo(() => (node.controlInputs ?? []).filter(input => !input.visible), [node.controlInputs]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return needle ? available.filter(input => `${input.label} ${input.group} ${t(input.label)} ${t(input.group)}`.toLocaleLowerCase().includes(needle)) : available;
  }, [available, query]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!rootRef.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  useEffect(() => { if (open) searchRef.current?.focus(); }, [open]);
  if (!clipId || !(node.controlInputs?.length)) return null;

  const stopPointer = (event: ReactPointerEvent) => event.stopPropagation();
  const expose = (properties: readonly string[]) => {
    exposeParameterSourceInputs(clipId, properties);
    setQuery('');
    setOpen(false);
  };

  return <div ref={rootRef} className="node-control-input-picker"
    style={{
      left: node.layout.x + 7,
      top: node.layout.y + getNodePortStartY(node) + node.inputs.length * nodePortRowHeight(node) - 4,
    }} onPointerDown={stopPointer}>
    <button type="button" className="node-control-input-add" aria-label={t('Add input to {name}', { name: nodeText(node.label) })}
      aria-haspopup="dialog" aria-expanded={open} title={available.length ? t('Add or reset inputs') : t('Reset inputs')}
      onPointerDown={stopPointer} onClick={event => { event.stopPropagation(); setOpen(value => !value); }}>
      +
    </button>
    {open && <div className="node-control-input-menu" role="dialog" aria-label={t('Inputs for {name}', { name: nodeText(node.label) })}
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); } }}>
      <div className="node-control-input-menu-head">
        <input ref={searchRef} type="search" value={query} placeholder={t('Search inputs')} aria-label={t('Search inputs')}
          onChange={event => setQuery(event.currentTarget.value)} onPointerDown={stopPointer} />
        <button type="button" disabled={!available.length} onPointerDown={stopPointer}
          onClick={() => expose(available.map(input => input.property))}>{t('All')}</button>
        <button type="button" onPointerDown={stopPointer}
          onClick={() => { resetParameterSourceInputs(clipId, node.controlInputs!.map(input => input.property)); setQuery(''); setOpen(false); }}>{t('Reset')}</button>
      </div>
      <div className="node-control-input-options">
        {filtered.map(input => <button type="button" key={input.property} title={t(input.group)}
          onPointerDown={stopPointer} onClick={() => expose([input.property])}>
          <span>{t(input.label)}</span><small>{t(input.group)}</small>
        </button>)}
        {!filtered.length && <span className="node-control-input-empty">{t('No matching inputs')}</span>}
      </div>
    </div>}
  </div>;
}
