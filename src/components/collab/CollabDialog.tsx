import { useDialogKeys } from '../common/useDialogKeys';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { HowItWorks } from './HowItWorks';

/** Frame of the sharing dialogs: focus stays inside, Escape closes. */
export function CollabDialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const titleId = useId(), dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    (dialog.current?.querySelector<HTMLElement>('[data-autofocus]') ?? dialog.current)?.focus();
    return () => { if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  useDialogKeys(dialog, onClose);
  return (
    <div className="collab-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={dialog} className="collab-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <header><h2 id={titleId}>{title}</h2><button type="button" className="collab-close" onClick={onClose} aria-label="Close">×</button></header>
        {children}
        <HowItWorks />
      </div>
    </div>
  );
}
