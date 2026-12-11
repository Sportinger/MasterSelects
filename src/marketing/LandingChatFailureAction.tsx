import { useAccountStore } from '../stores/accountStore';
import type { LandingChatFailureAction as FailureAction } from './landingChatFailure';
import { t } from '../i18n';

/** The way out of an access failure on the start page: Sign in, or Prices when the account needs a plan. */
export function LandingChatFailureAction({ action }: { action: FailureAction }) {
  const openAuthDialog = useAccountStore((state) => state.openAuthDialog);
  const openPricingDialog = useAccountStore((state) => state.openPricingDialog);
  return (
    <button
      type="button"
      className="landing-chat-failure-action"
      onClick={action === 'sign-in' ? openAuthDialog : openPricingDialog}
      // A mouse or touch press must not leave a focus ring behind; the keyboard keeps :focus-visible.
      onPointerUp={(event) => event.currentTarget.blur()}
    >
      {action === 'sign-in' ? t('Sign in') : t('Prices')}
    </button>
  );
}
