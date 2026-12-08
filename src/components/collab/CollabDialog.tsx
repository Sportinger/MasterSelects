import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

/** Frame of the sharing dialogs: focus stays inside, Escape closes. */
export function CollabDialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const titleId = useId(), dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    (dialog.current?.querySelector<HTMLElement>('[data-autofocus]') ?? dialog.current)?.focus();
    return () => { if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  const onKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation(); // editor shortcuts do not act behind the dialog
    if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
    if (event.key !== 'Tab') return;
    const controls = [...dialog.current!.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled)')], first = controls[0], last = controls.at(-1);
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  };
  return (
    <div className="collab-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={dialog} className="collab-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onKeyDown={onKeyDown}>
        <header><h2 id={titleId}>{title}</h2><button type="button" className="collab-close" onClick={onClose} aria-label="Close">×</button></header>
        {children}
      </div>
    </div>
  );
}
