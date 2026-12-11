import type { MouseEvent } from 'react';
import { IconUser } from '@tabler/icons-react';
import { useShallow } from 'zustand/react/shallow';
import { useAccountStore } from '../../../stores/accountStore';
import { CreditBurnMeter } from '../CreditBurnMeter';
import './ToolbarAccount.css';
import { t } from '../../../i18n';

/** A mouse or touch click leaves no focus ring behind; keyboard focus stays visible. */
function releasePointerFocus(event: MouseEvent<HTMLButtonElement>): void {
  if (event.detail > 0) event.currentTarget.blur();
}

function accountInitial(name: string): string {
  const first = name.trim().match(/\p{L}|\p{N}/u)?.[0];
  return first ? first.toLocaleUpperCase() : '';
}

/**
 * Top-right account corner of the toolbar.
 * Signed out: a clear "Sign in" button, plus the guest credits only while the guest balance is above zero.
 * Signed in: the gold credits pill and a round account button; both open the account dialog.
 */
export function ToolbarAccount() {
  const {
    hasCredits,
    isAuthenticated,
    isGuest,
    isInitialized,
    name,
    openAccountDialog,
    openAuthDialog,
  } = useAccountStore(useShallow((state) => ({
    hasCredits: state.creditBalance > 0,
    isAuthenticated: state.session?.authenticated === true,
    isGuest: state.session?.guest === true,
    isInitialized: state.isInitialized,
    name: state.user?.displayName || state.user?.email || '',
    openAccountDialog: state.openAccountDialog,
    openAuthDialog: state.openAuthDialog,
  })));

  // Until the account is known, a "Sign in" button would flash for people who are signed in.
  if (!isInitialized) return null;

  if (!isAuthenticated) {
    return (
      <div className="toolbar-account">
        {isGuest && hasCredits && <CreditBurnMeter />}
        <button
          className="toolbar-sign-in"
          onClick={(event) => {
            releasePointerFocus(event);
            openAuthDialog();
          }}
          title={t('Sign in with your email or Google')}
          type="button"
        >
          {t('Sign in')}
        </button>
      </div>
    );
  }

  const initial = accountInitial(name);
  return (
    <div className="toolbar-account">
      <CreditBurnMeter />
      <button
        aria-label={name ? t('Account: {name}', { name }) : t('Account')}
        className="toolbar-account-avatar"
        onClick={(event) => {
          releasePointerFocus(event);
          openAccountDialog();
        }}
        title={name ? t('{name} · Account', { name }) : t('Account')}
        type="button"
      >
        {initial || <IconUser size={13} stroke={2} aria-hidden="true" />}
      </button>
    </div>
  );
}
