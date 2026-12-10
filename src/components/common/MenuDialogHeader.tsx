import type { ReactNode } from 'react';

interface MenuDialogHeaderProps {
  /** Small uppercase line under the wordmark, e.g. "Sign in" or "Account". */
  kicker: string;
  onClose: () => void;
  /** Optional content between the wordmark and Close, e.g. the signed-in person. */
  children?: ReactNode;
  /** Id of the kicker heading, for dialogs named by it (aria-labelledby). */
  titleId?: string;
}

/** Wordmark, kicker and a round Close button: the top of every account menu (see menuDialogs.css). */
export function MenuDialogHeader({ children, kicker, onClose, titleId }: MenuDialogHeaderProps) {
  return (
    <div className="ms-menu-header">
      <div className="changelog-heading">
        <span className="changelog-brand" aria-label="MasterSelects">
          <span className="changelog-brand-master">Master</span>
          <span className="changelog-brand-selects">Selects</span>
        </span>
        <h2 className="changelog-header-title" id={titleId}>{kicker}</h2>
      </div>
      <div className="ms-menu-row">
        {children}
        <button className="changelog-header-button" onClick={onClose} type="button">
          Close
        </button>
      </div>
    </div>
  );
}
