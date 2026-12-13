import { useCallback, useEffect, useRef, useState } from 'react';
import { isLocalDevAuthHost } from './localDevAuth';
import { IconCloud, IconMail, IconMailOpened, IconSparkles, IconUsers } from '@tabler/icons-react';
import { useDialogKeys } from './useDialogKeys';
import { useAccountStore } from '../../stores/accountStore';
import type { BillingPlanId } from '../../services/cloudApi';
import { BILLING_PLANS } from '../../services/billingPlans';
import { getAndroidApp } from '../../services/android/androidApp';
import { MenuDialogHeader } from './MenuDialogHeader';
import './authBillingDialogs.css';
import './menuDialogs.css';
import './AuthDialog.css';
import { formatNumber, t } from '../../i18n';
import { tr } from '../../i18n/rich';

const DEV_PLANS: { id: BillingPlanId; label: string }[] = [
  { id: 'free', label: 'Free' },
  { id: 'starter', label: 'Starter' },
  { id: 'pro', label: 'Pro' },
  { id: 'studio', label: 'Studio' },
];

function isLocalDev(): boolean {
  if (typeof window === 'undefined') return false;
  const { hostname, port } = window.location;
  return isLocalDevAuthHost(hostname, port, import.meta.env.DEV);
}

const WELCOME_CREDITS = formatNumber(
  BILLING_PLANS.find((plan) => plan.id === 'free')?.credits ?? 0,
);

const STEPS = [t('Email'), t('Open the link'), t('Done')];

interface AuthDialogProps {
  onClose: () => void;
}

function GoogleLogo() {
  return (
    <svg className="auth-dialog-google-logo" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="#4285F4"
        d="M21.6 12.23c0-.78-.07-1.53-.2-2.23H12v4.22h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.9-1.75 2.98-4.33 2.98-7.52z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.7 0 4.96-.9 6.62-2.43l-3.24-2.51c-.9.6-2.04.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.06v2.59A10 10 0 0 0 12 22z"
      />
      <path
        fill="#FBBC05"
        d="M6.41 13.9a6 6 0 0 1 0-3.8V7.51H3.06a10 10 0 0 0 0 8.98l3.35-2.59z"
      />
      <path
        fill="#EA4335"
        d="M12 5.98c1.47 0 2.8.5 3.84 1.5l2.85-2.85A9.57 9.57 0 0 0 12 2a10 10 0 0 0-8.94 5.51l3.35 2.59C7.2 7.74 9.4 5.98 12 5.98z"
      />
    </svg>
  );
}

export function AuthDialog({ onClose }: AuthDialogProps) {
  const androidApp = getAndroidApp();
  const [showPlans, setShowPlans] = useState(false);
  const [email, setEmail] = useState('');
  const [isClosing, setIsClosing] = useState(false);
  // After "Use another email" the form comes back although the store still holds the sent notice.
  const [isChangingEmail, setIsChangingEmail] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const { devLogin, error, isLoading, login, notice } = useAccountStore();
  const isLinkSent = Boolean(notice) && !error && !isChangingEmail;

  const handleClose = useCallback(() => {
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(() => {
      onClose();
    }, 200);
  }, [isClosing, onClose]);

  useDialogKeys(dialogRef, handleClose);

  // Tab starts inside the dialog, not in the editor behind it.
  useEffect(() => {
    if (!dialogRef.current?.contains(document.activeElement)) dialogRef.current?.focus();
  }, []);

  const handleBackdropClick = (event: React.MouseEvent) => {
    if (event.target === event.currentTarget) {
      handleClose();
    }
  };

  const sendLink = async () => {
    setIsChangingEmail(false);
    await login({ email, provider: 'magic_link' });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    await sendLink();
  };

  const handleGoogleSignIn = async () => {
    await login({ email, provider: 'google' });
  };

  const androidLinkButton = androidApp && (
    <button
      className="ms-menu-secondary ms-menu-wide"
      disabled={isLoading}
      onClick={() => { void androidApp.openEmailSignInLink().catch(() => {}); }}
      type="button"
    >
      <IconMail size={18} aria-hidden="true" />
      <span>{t('Open email sign-in link')}</span>
    </button>
  );

  return (
    <div className={`whats-new-backdrop ${isClosing ? 'closing' : ''}`} onClick={handleBackdropClick}>
      <div
        ref={dialogRef}
        className="welcome-overlay ms-menu-dialog auth-dialog-signin"
        role="dialog"
        aria-modal="true"
        aria-label={t('Sign in or create account')}
        tabIndex={-1}
      >
        <MenuDialogHeader kicker={t('Sign in')} onClose={handleClose} />

        <div className="ms-menu-body">
          {!androidApp && !isLinkSent && (
            <button
              className="ms-menu-secondary ms-menu-wide"
              disabled={isLoading}
              onClick={handleGoogleSignIn}
              type="button"
            >
              <GoogleLogo />
              <span>{isLoading ? t('Opening Google...') : t('Continue with Google')}</span>
            </button>
          )}

          <ol className="ms-menu-steps" aria-label={t('Sign-in steps')}>
            {STEPS.map((label, index) => (
              <li key={label} aria-current={index === (isLinkSent ? 1 : 0) ? 'step' : undefined}>
                {index + 1} {label}
              </li>
            ))}
          </ol>

          {isLinkSent ? (
            <div className="ms-menu-glass is-blue auth-signin-sent" role="status">
              <IconMailOpened size={22} stroke={1.8} aria-hidden="true" />
              <div className="auth-signin-sent-copy">
                <strong>{t('Open the link in your email')}</strong>
                <span className="ms-menu-sub">
                  {tr('Sent to {email}. Not there? Check your spam folder.', { email: <span className="auth-signin-sent-email">{email}</span> })}
                </span>
              </div>
            </div>
          ) : (
            <form className="ms-menu-row is-stacking" onSubmit={handleSubmit}>
              <input
                aria-label={t('Email')}
                autoComplete="email"
                autoFocus={Boolean(androidApp)}
                className="ms-menu-field"
                placeholder={t('you@example.com')}
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <button className="ms-menu-primary" disabled={isLoading || !email.trim()} type="submit">
                {isLoading ? t('Sending...') : t('Send link')}
              </button>
            </form>
          )}

          {isLinkSent && (
            <div className="ms-menu-row auth-signin-sent-actions">
              <button className="ms-menu-secondary" disabled={isLoading} onClick={() => { void sendLink(); }} type="button">
                {isLoading ? t('Sending...') : t('Send again')}
              </button>
              <button className="ms-menu-link" onClick={() => setIsChangingEmail(true)} type="button">
                {t('Use another email')}
              </button>
            </div>
          )}

          {androidLinkButton}

          {!isLinkSent && (
            <ul className="ms-menu-tiles" aria-label={t('What you get')}>
              <li className="ms-menu-glass is-blue ms-menu-tile">
                <IconUsers size={16} stroke={1.9} aria-hidden="true" />
                <strong>{t('Edit together')}</strong>
                <span className="ms-menu-sub">{t('Share a project, live')}</span>
              </li>
              <li className="ms-menu-glass is-gold ms-menu-tile">
                <IconSparkles size={16} stroke={1.9} aria-hidden="true" />
                <strong>{t('{count} credits', { count: WELCOME_CREDITS })}</strong>
                <span className="ms-menu-sub">{t('Free, for AI')}</span>
              </li>
              <li className="ms-menu-glass is-green ms-menu-tile">
                <IconCloud size={16} stroke={1.9} aria-hidden="true" />
                <strong>{t('Cloud')}</strong>
                <span className="ms-menu-sub">{t('Keep projects online')}</span>
              </li>
            </ul>
          )}

          <p className="ms-menu-note">
            {androidApp
              ? t('Send yourself a link, then open it with MasterSelects or paste it here. Local editing works without signing in.')
              : t('Free. No password. New accounts are created automatically.')}
          </p>

          {error && <div className="ms-menu-message is-error" role="alert">{error}</div>}

          {isLocalDev() && (
            <div className="auth-dialog-dev-section">
              <button
                type="button"
                className="auth-dev-toggle"
                aria-expanded={showPlans}
                onClick={() => setShowPlans(open => !open)}
              >
                {t('Dev Quick Login')}
              </button>
              {showPlans && (
                <>
                  <div className="auth-dialog-dev-plans">
                    {DEV_PLANS.map((plan) => (
                      <button
                        key={plan.id}
                        className="ms-menu-secondary auth-dialog-dev-plan-btn"
                        disabled={isLoading}
                        type="button"
                        onClick={() => devLogin(plan.id)}
                      >
                        {plan.label}
                      </button>
                    ))}
                  </div>
                  <span className="auth-dialog-dev-hint">
                    {t('Localhost only — creates a dev session with the selected plan.')}
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
