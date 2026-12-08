import { useCollabStore } from '../../stores/collabStore';
import { useEffect, useRef, useState } from 'react';
import { getPanelConfig } from '../../stores/dockStore/panelRegistry';
import { usePresenceStore, type PresencePerson } from '../../stores/presenceStore';
import { ShowControls } from './ShowControls';

const presence = () => import('../../services/collab/presence');
const initials = (name: string): string => name.split(/\s+/u).map(part => part[0] ?? '').join('').slice(0, 2).toUpperCase();
/** For example "Nodes, Interview 3, Opacity". */
function describePlace({ state }: PresencePerson): string {
  return [state.panel ? getPanelConfig(state.panel).title : null, state.object?.name, state.field !== state.object?.name ? state.field : null].filter(Boolean).join(', ') || 'In the project';
}

/** Everyone else in the project: where they are, one click to get there, and following along. */
export function PresencePeople() {
  const { people, following, output, quiet, setQuiet } = usePresenceStore(), show = useCollabStore(state => state.features.includes('show'));
  const [open, setOpen] = useState(false), root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); } };
    window.addEventListener('pointerdown', outside, true); window.addEventListener('keydown', escape, true);
    return () => { window.removeEventListener('pointerdown', outside, true); window.removeEventListener('keydown', escape, true); };
  }, [open]);
  if (!people.length) return null;
  const go = (person: PresencePerson) => { setOpen(false); void presence().then(({ goTo }) => goTo(person.id)); };
  const followed = people.find(person => person.id === following);
  return (
    <div className="presence-people" ref={root} onPointerUp={event => { if (event.target instanceof HTMLElement) event.target.closest('button')?.blur(); }}>
      {show && <ShowControls />}
      {followed && <button type="button" className="presence-following" style={{ '--person': followed.color } as React.CSSProperties} onClick={() => { void presence().then(({ stopFollowing }) => stopFollowing()); }}>Following {followed.name} · Stop</button>}
      {people.slice(0, 4).map(person => (
        <button key={person.id} type="button" className="presence-avatar" style={{ '--person': person.color } as React.CSSProperties} title={`${person.name}: ${describePlace(person)}. Click to go there.`} aria-label={`Go to ${person.name}: ${describePlace(person)}`} onClick={() => go(person)}>{initials(person.name)}</button>
      ))}
      <button type="button" className="presence-more" aria-expanded={open} aria-label="Where everyone is" title="Where everyone is" onClick={() => setOpen(value => !value)}>{people.length > 4 ? `+${people.length - 4}` : '▾'}</button>
      {open && (
        <div className="presence-list">
          {people.map(person => (
            <div key={person.id} className="presence-row" style={{ '--person': person.color } as React.CSSProperties}>
              <button type="button" className="presence-place" onClick={() => go(person)}><strong>{person.name}</strong><small>{describePlace(person)}</small></button>
              {!person.agent && <button type="button" onClick={() => { setOpen(false); void presence().then(({ follow, stopFollowing }) => person.id === following ? stopFollowing() : follow(person.id)); }}>{person.id === following ? 'Stop' : 'Follow'}</button>}
            </div>
          ))}
          {show && <label className="presence-quiet"><input type="checkbox" checked={output} onChange={event => { const on = event.target.checked; setOpen(false); void import('../../services/collab/showOutput').then(({ setShowOutput }) => setShowOutput(on)); }} /> This computer shows the output</label>}
          <label className="presence-quiet"><input type="checkbox" checked={quiet} onChange={event => setQuiet(event.target.checked)} /> Hide marks and pointers</label>
        </div>
      )}
    </div>
  );
}
