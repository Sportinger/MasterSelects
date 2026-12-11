import { useDialogKeys } from '../common/useDialogKeys';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { MenuDialogHeader } from '../common/MenuDialogHeader';
import { HowItWorks } from './HowItWorks';
import '../common/WhatsNewDialog.css';
import '../common/menuDialogs.css';
import './ShareDialog.css';
import { t } from '../../i18n';

interface CollabDialogProps {
  title: string;
  children: ReactNode;
  onClose: () => void;
  /** The account-menu look (wordmark, glass panels, round buttons); the sharing window uses it. */
  look?: 'menu';
  wide?: boolean;
}

/** Frame of the sharing dialogs: focus stays inside, Escape closes. */
export function CollabDialog({ title, children, onClose, look, wide }: CollabDialogProps) {
  const titleId = useId(), dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    (dialog.current?.querySelector<HTMLElement>('[data-autofocus]') ?? dialog.current)?.focus();
    return () => { if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  useDialogKeys(dialog, onClose);
  const menu = look === 'menu';
  const className = menu ? `collab-dialog ms-menu-dialog ms-share${wide ? ' is-wide' : ''}` : 'collab-dialog';
  return (
    <div className="collab-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={dialog} className={className} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        {menu ? (
          <>
            <MenuDialogHeader kicker={title} onClose={onClose} titleId={titleId} />
            <div className="ms-menu-body">
              {children}
              <HowItWorks />
            </div>
          </>
        ) : (
          <>
            <header><h2 id={titleId}>{title}</h2><button type="button" className="collab-close" onClick={onClose} aria-label={t('Close')}>×</button></header>
            {children}
            <HowItWorks />
          </>
        )}
      </div>
    </div>
  );
}
