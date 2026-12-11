import type { MouseEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAccountStore } from '../../../stores/accountStore';
import { CreditBurnMeter } from '../CreditBurnMeter';
import './ToolbarAccount.css';
import { t } from '../../../i18n';

/** A mouse or touch click leaves no focus ring behind; keyboard focus stays visible. */
function releasePointerFocus(event: MouseEvent<HTMLButtonElement>): void {
  if (event.detail > 0) event.currentTarget.blur();
}

/**
 * Top-right account corner of the toolbar.
 * Signed out: a clear "Sign in" button, plus the guest credits only while the guest balance is above zero.
 * Signed in: one button, the gold credits pill with the round account initial at its right end; it opens the account dialog.
 */
export function ToolbarAccount() {
  const {
    hasCredits,
    isAuthenticated,
    isGuest,
    isInitialized,
    name,
    openAuthDialog,
  } = useAccountStore(useShallow((state) => ({
    hasCredits: state.creditBalance > 0,
    isAuthenticated: state.session?.authenticated === true,
    isGuest: state.session?.guest === true,
    isInitialized: state.isInitialized,
    name: state.user?.displayName || state.user?.email || '',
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

  return (
    <div className="toolbar-account">
      <CreditBurnMeter account={{ name }} />
    </div>
  );
}
