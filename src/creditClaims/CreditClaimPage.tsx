import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent, MouseEvent } from 'react';
import { IconArrowRight, IconLock, IconMail } from '@tabler/icons-react';
import { cloudApi, type CreditClaimRedeemResponse, type CreditClaimStatusResponse } from '../services/cloudApi';
import { navigateToTrustedUrl } from '../services/security/trustedNavigation';
import './CreditClaimPage.css';
import { formatNumber, t, getLanguage } from '../i18n';

type LoadState = 'error' | 'loading' | 'ready';

function getClaimCode(): string {
  const params = new URLSearchParams(window.location.search);
  return params.get('code')?.trim() || params.get('token')?.trim() || '';
}

function getRedeemCode(): string {
  const params = new URLSearchParams(window.location.search);
  return params.get('redeem')?.trim() || '';
}

function formatDate(value: string | null): string | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return new Intl.DateTimeFormat(getLanguage(), {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function getStatusLabel(status: CreditClaimStatusResponse['claim']['status']): string {
  switch (status) {
    case 'available':
      return t('Ready to claim');
    case 'claimed':
      return t('Already claimed');
    case 'expired':
      return t('Expired');
    case 'revoked':
      return t('Revoked');
    case 'invalid':
      return t('Unavailable');
    default:
      return t('Unavailable');
  }
}

export function CreditClaimPage() {
  const code = useMemo(getClaimCode, []);
  const redeemCode = useMemo(getRedeemCode, []);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [status, setStatus] = useState<CreditClaimStatusResponse | null>(null);
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [redeemed, setRedeemed] = useState<CreditClaimRedeemResponse | null>(null);
  const [claimedEmail, setClaimedEmail] = useState('');

  const loadClaim = useCallback(async () => {
    if (!code) {
      setError(t('This credit claim link is missing its code.'));
      setLoadState('error');
      return;
    }

    setLoadState('loading');
    setError(null);

    try {
      const nextStatus = await cloudApi.credits.claimStatus(code);
      setStatus(nextStatus);
      if (nextStatus.session.email) {
        setEmail(nextStatus.session.email);
      }
      setLoadState('ready');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('This credit claim could not be loaded.'));
      setLoadState('error');
    }
  }, [code]);

  useEffect(() => {
    void loadClaim();
  }, [loadClaim]);

  const claim = status?.claim ?? null;
  const authenticated = Boolean(status?.session.authenticated);
  const expiresLabel = formatDate(claim?.expiresAt ?? null);
  const claimedLabel = formatDate(claim?.claimedAt ?? null);
  const canSubmit = Boolean(
    !redeemed
    && claim
    && claim.status === 'available'
    && email.trim()
    && !submitting
    && (!claim.freeOffer || redeemCode),
  );
  const buttonLabel = claim?.freeOffer
    ? authenticated ? t('Open account to redeem') : t('Sign in to redeem')
    : t('Claim Credits');
  const headline = claim ? claim.freeOffer ? t('FREE FOR YOU') : t('Claim {amount} Credits', { amount: formatNumber(claim.amount) }) : t('Credit Claim');
  const claimedRecipient = claimedEmail || status?.session.email || email.trim();

  const handleBackgroundClick = useCallback(() => {
    if (redeemed) {
      window.location.assign('/');
    }
  }, [redeemed]);

  const stopPanelClick = useCallback((event: MouseEvent<HTMLElement>) => {
    event.stopPropagation();
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!claim || !canSubmit) {
      return;
    }

    setSubmitting(true);
    setError(null);
    setMessage(null);

    try {
      if (claim.freeOffer) {
        if (!redeemCode) {
          setError(t('This gift link is missing its redeem code.'));
          return;
        }

        const redirectTo = `/?redeem=${encodeURIComponent(redeemCode)}`;
        if (authenticated) {
          window.location.assign(redirectTo);
          return;
        }

        const login = await cloudApi.auth.login({
          email: email.trim(),
          provider: 'magic_link',
          redirectTo,
        });

        if (login.authorizationUrl) {
          navigateToTrustedUrl(login.authorizationUrl, 'sign-in');
          return;
        }

        if (login.verificationUrl && login.delivery === 'debug_link') {
          navigateToTrustedUrl(login.verificationUrl, 'magic-link verification');
          return;
        }

        setMessage(login.message ?? t('Check your email to finish signing in, then redeem your gift in Account.'));
        return;
      }

      if (!authenticated) {
        const login = await cloudApi.auth.login({
          email: email.trim(),
          provider: 'magic_link',
          redirectTo: `${window.location.pathname}${window.location.search}`,
        });

        if (login.authorizationUrl) {
          navigateToTrustedUrl(login.authorizationUrl, 'sign-in');
          return;
        }

        if (login.verificationUrl && login.delivery === 'debug_link') {
          navigateToTrustedUrl(login.verificationUrl, 'magic-link verification');
          return;
        }

        if (login.nextStep === 'check_email' || login.delivery === 'email_sent') {
          setMessage(login.message ?? t('Check your email to verify this credit claim.'));
          return;
        }

        setMessage(login.message ?? t('Check your email to verify this credit claim.'));
        return;
      }

      const result = await cloudApi.credits.redeemClaim({
        code,
        email: email.trim(),
      });

      setRedeemed(result);
      setClaimedEmail(status?.session.email ?? email.trim());
      setMessage(result.message ?? `${result.amount} credits have been added.`);
      await loadClaim();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('The claim could not be completed.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main
      className={`credit-claim-page${redeemed ? ' credit-claim-page-claimed' : ''}`}
      onClick={handleBackgroundClick}
    >
      <div className="credit-claim-live-background" aria-hidden="true">
        <iframe
          className="credit-claim-live-frame"
          src="/?entry=editor&claimBackground=1"
          tabIndex={-1}
          title=""
        />
      </div>
      <div className="credit-claim-background-scrim" aria-hidden="true" />
      <section className="credit-claim-shell" aria-labelledby="credit-claim-title">
        <div className="credit-claim-assets" aria-hidden="true">
          <img className="credit-claim-burst credit-claim-burst-left" src="/credit-claims/coin-burst-left.png" alt="" />
          <img className="credit-claim-burst credit-claim-burst-right" src="/credit-claims/coin-burst-right.png" alt="" />
          <img className="credit-claim-ribbon credit-claim-ribbon-left" src="/credit-claims/gold-ribbon.png" alt="" />
          <img className="credit-claim-ribbon credit-claim-ribbon-right" src="/credit-claims/gold-ribbon.png" alt="" />
          <img className="credit-claim-float-coin credit-claim-float-coin-silver" src="/credit-claims/ms-coin-silver.png" alt="" />
        </div>

        {loadState === 'loading' ? (
          <div className="credit-claim-panel" onClick={stopPanelClick}>
            <p className="credit-claim-muted">{t('Loading credit claim...')}</p>
          </div>
        ) : loadState === 'error' ? (
          <div className="credit-claim-panel" onClick={stopPanelClick}>
            <img className="credit-claim-panel-coin" src="/credit-claims/ms-coin-gold.png" alt="" aria-hidden="true" />
            <h1 id="credit-claim-title">{t('Credit Claim')}</h1>
            <p className="credit-claim-error">{error}</p>
          </div>
        ) : claim ? (
          <div
            className={`credit-claim-panel${redeemed ? ' credit-claim-panel-claimed' : ''}`}
            onClick={stopPanelClick}
          >
            <img className="credit-claim-panel-coin" src="/credit-claims/ms-coin-gold.png" alt="" aria-hidden="true" />
            {redeemed ? (
              <div className="credit-claim-claimed">
                <span className="credit-claim-status credit-claim-status-available">{t('Claim complete')}</span>
                <h1 id="credit-claim-title">{t('{amount} Credits Claimed', { amount: formatNumber(redeemed.amount) })}</h1>
                {claimedRecipient && <p className="credit-claim-claimed-email">{t('to {recipient}', { recipient: claimedRecipient })}</p>}
                <div className="credit-claim-amount">
                  <strong>{formatNumber(redeemed.creditBalance)}</strong>
                  <span>{t('current balance')}</span>
                </div>
              </div>
            ) : (
              <>
                <div className="credit-claim-heading">
                  <div>
                    <span className={`credit-claim-status credit-claim-status-${claim.status}`}>
                      {claim.freeOffer ? t('Personal gift') : getStatusLabel(claim.status)}
                    </span>
                    <h1 id="credit-claim-title">{headline}</h1>
                  </div>
                </div>

                <div className="credit-claim-amount">
                  <strong>{formatNumber(claim.amount)}</strong>
                  <span>{t('credits')}</span>
                </div>

                {claim.freeOffer && (
                  <>
                    <p className="credit-claim-free-expiry">{t('ONE HOUR')}</p>
                    <div className="credit-claim-gift-code">
                      <span>{t('Your six-digit gift code')}</span>
                      <strong>{redeemCode}</strong>
                    </div>
                  </>
                )}

                {claim.description && <p className="credit-claim-description">{claim.description}</p>}

                <div className="credit-claim-meta">
                  <span>
                    <IconLock size={15} stroke={1.8} />
                    {claim.emailLocked ? t('Locked to recipient email') : t('First verified claimant')}
                  </span>
                  {expiresLabel && <span>{t('Expires {date}', { date: expiresLabel })}</span>}
                  {claimedLabel && <span>{t('Claimed {date}', { date: claimedLabel })}</span>}
                </div>

                <form className="credit-claim-form" onSubmit={handleSubmit}>
                  <label htmlFor="claim-email">{t('Email')}</label>
                  <div className="credit-claim-email-row">
                    <IconMail size={18} stroke={1.8} aria-hidden="true" />
                    <input
                      autoComplete="email"
                      disabled={submitting || claim.status !== 'available'}
                      id="claim-email"
                      inputMode="email"
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder={t('you@example.com')}
                      type="email"
                      value={email}
                    />
                  </div>

                  <button className="credit-claim-button" disabled={!canSubmit} type="submit">
                    <IconArrowRight size={18} stroke={1.9} />
                    <span>{submitting ? t('Working...') : buttonLabel}</span>
                  </button>
                </form>

                {message && <p className="credit-claim-success">{message}</p>}
                {error && <p className="credit-claim-error">{error}</p>}
              </>
            )}
          </div>
        ) : null}
        <img
          className="credit-claim-foreground-ribbon"
          src="/credit-claims/gold-ribbon.png"
          alt=""
          aria-hidden="true"
        />
      </section>
      <nav aria-label={t('Legal')} className="credit-claim-legal-links">
        <a href="/impressum">{t('Impressum')}</a>
        <a href="/datenschutz">{t('Datenschutz')}</a>
      </nav>
    </main>
  );
}
