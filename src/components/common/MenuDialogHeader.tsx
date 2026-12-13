import { IconX } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { t } from '../../i18n';

interface MenuDialogHeaderProps {
  /** Dialog title, e.g. "Sign in" or "Account". */
  kicker: string;
  onClose: () => void;
  /** Optional content between the wordmark and Close, e.g. the signed-in person. */
  children?: ReactNode;
  /** Id of the kicker heading, for dialogs named by it (aria-labelledby). */
  titleId?: string;
}

/** Wordmark, kicker and a Close button: the top of every account menu (see menuDialogs.css). */
export function MenuDialogHeader({ children, kicker, onClose, titleId }: MenuDialogHeaderProps) {
  return (
    <div className="ms-menu-header">
      <div className="ms-menu-heading">
        <span aria-label={t('MasterSelects')}>
          {t('Master')}
          <span>{t('Selects')}</span>
        </span>
        <h2 id={titleId}>{kicker}</h2>
      </div>
      <div className="ms-menu-row">
        {children}
        <button className="ms-menu-close" aria-label={t('Close')} onClick={onClose} type="button">
          <IconX size={17} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
