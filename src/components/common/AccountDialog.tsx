import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { IconUser } from '@tabler/icons-react';
import { useAccountStore } from '../../stores/accountStore';
import { cloudApi } from '../../services/cloudApi';
import { getAndroidApp } from '../../services/android/androidApp';
import { applyConfirmedCreditUpdate } from '../../services/credits/creditBalanceCoordinator';
import { MenuDialogHeader } from './MenuDialogHeader';
import { ProjectOverview } from './projectOverview/ProjectOverview';
import { projectFileService } from '../../services/project/ProjectFileService';
import { RECENT_PROJECTS_CHANGED_EVENT, requestOpenRecentProject, type RecentProjectEntry } from '../../services/project/recentProjects';
import { useDialogKeys } from './useDialogKeys';
import './menuDialogs.css';
import './AccountDialog.css';
import { formatNumber, t, getLanguage } from '../../i18n';

type AccountPanel = 'gift' | 'usage' | null;

interface AccountDialogProps {
  initialRedeemCode?: string;
  onClose: () => void;
  onRedeemed?: () => void;
}

function formatCredits(value: number): string {
  return formatNumber(value);
}

function formatSubscriptionStatus(status: string | null | undefined): string {
  if (!status) {
    return t('No active subscription');
  }

  return status
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function formatBillingDate(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return new Intl.DateTimeFormat(getLanguage(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function AccountDialog({ initialRedeemCode = '', onClose, onRedeemed }: AccountDialogProps) {
  const {
    billingSummary,
    error,
    isLoading,
    loadAccountState,
    logout,
    openAuthDialog,
    openBillingPortal,
    openPricingDialog,
    session,
  } = useAccountStore();
  const androidApp = getAndroidApp();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [isClosing, setIsClosing] = useState(false);
  // A gift link (?redeem=123456) opens the gift code panel right away.
  const [panel, setPanel] = useState<AccountPanel>(initialRedeemCode ? 'gift' : null);
  const [redeemCode, setRedeemCode] = useState(initialRedeemCode);
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [redeemNotice, setRedeemNotice] = useState<string | null>(null);
  const [isRedeeming, setIsRedeeming] = useState(false);
  const [recentProjects, setRecentProjects] = useState<RecentProjectEntry[]>(() => projectFileService.getRecentProjects());

  useEffect(() => {
    const refresh = () => setRecentProjects(projectFileService.getRecentProjects());
    window.addEventListener(RECENT_PROJECTS_CHANGED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(RECENT_PROJECTS_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  useEffect(() => {
    setRedeemCode(initialRedeemCode);
    if (initialRedeemCode) setPanel('gift');
  }, [initialRedeemCode]);

  const handleClose = useCallback(() => {
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(() => {
      onClose();
    }, 200);
  }, [onClose, isClosing]);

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

  // The toolbar opens it, with its progress and messages; the dialog only closes.
  const openProject = (project: RecentProjectEntry) => {
    if (projectFileService.hasUnsavedChanges() && !window.confirm(t('You have unsaved changes. Switch projects?'))) return;
    handleClose();
    requestOpenRecentProject(project.id);
  };

  const togglePanel = (next: Exclude<AccountPanel, null>) => {
    setPanel((current) => (current === next ? null : next));
  };

  const summary = billingSummary;
  const isAuthenticated = session?.authenticated === true;
  const displayName = summary?.user?.displayName || summary?.user?.email || t('Guest');
  const email = summary?.user?.email ?? '';
  const initial = displayName.trim().match(/\p{L}|\p{N}/u)?.[0]?.toLocaleUpperCase() ?? '';
  const hasBillingAccount = Boolean(summary?.stripeCustomerId);
  const currentPlanLabel = summary?.plan.label || 'Free';
  const creditBalance = summary?.creditBalance ?? 0;
  const hostedAiLabel = summary?.hostedAIEnabled ? t('Hosted AI ready') : t('Hosted AI needs billing');
  const usageRows = (summary?.usage.byFeature ?? []).slice(0, 5);
  const subscriptionEndsAt = formatBillingDate(summary?.subscription?.currentPeriodEnd);
  const subscriptionStatusLabel = summary?.subscription?.cancelAtPeriodEnd
    ? t('Canceled')
    : formatSubscriptionStatus(summary?.subscription?.status);
  const subscriptionDetailLabel = summary?.subscription?.cancelAtPeriodEnd && subscriptionEndsAt
    ? t('Canceled · ends on {date}', { date: subscriptionEndsAt })
    : subscriptionStatusLabel;
  const canRedeem = /^\d{6}$/.test(redeemCode.trim()) && Boolean(email) && !isRedeeming && !isLoading;

  const handleRedeem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canRedeem) return;

    setIsRedeeming(true);
    setRedeemError(null);
    setRedeemNotice(null);

    try {
      const result = await cloudApi.credits.redeemClaim({
        code: redeemCode.trim(),
        email,
        redeemCode: true,
      });
      if (result.ledgerEntryId) {
        applyConfirmedCreditUpdate({
          balance: result.creditBalance,
          credits: result.amount,
          kind: 'grant',
          mutationId: `grant:credit_claim:${result.ledgerEntryId}`,
          source: 'credit_claim',
        });
      }
      await loadAccountState();
      setRedeemNotice(t('{credits} credits added to your account.', { credits: formatCredits(result.amount) }));
      setRedeemCode('');
      onRedeemed?.();
    } catch (caught) {
      setRedeemError(caught instanceof Error ? caught.message : t('The gift code could not be redeemed.'));
    } finally {
      setIsRedeeming(false);
    }
  };

  return (
    <div className={`whats-new-backdrop ${isClosing ? 'closing' : ''}`} onClick={handleBackdropClick}>
      <div
        ref={dialogRef}
        className="welcome-overlay ms-menu-dialog is-wide auth-dialog-wide account-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={t('Account')}
        tabIndex={-1}
      >
        <MenuDialogHeader kicker={t('Account')} onClose={handleClose}>
          <div className="account-person">
            <span className="account-person-avatar" aria-hidden="true">
              {initial || <IconUser size={14} stroke={2} />}
            </span>
            <span className="account-person-text">
              <strong>{displayName}</strong>
              {email && email !== displayName && <span>{email}</span>}
            </span>
          </div>
        </MenuDialogHeader>

        <div className="ms-menu-body">
          <div className="account-cards">
            <div className="ms-menu-glass is-gold account-card">
              <span className="ms-menu-kicker">{t('Credits')}</span>
              <strong className="ms-menu-big is-gold">{formatCredits(creditBalance)}</strong>
              <span className="ms-menu-sub">{t('Available right now')}</span>
            </div>
            <div className="ms-menu-glass account-card">
              <span className="ms-menu-kicker">{t('Plan')}</span>
              <strong className="ms-menu-big account-plan-name">{currentPlanLabel}</strong>
              <span className="ms-menu-sub">{subscriptionDetailLabel}</span>
              <span className="ms-menu-sub">{hostedAiLabel}</span>
            </div>
          </div>

          {androidApp && (
            <p className="ms-menu-note">
              {t('Purchases are not available in this Android beta. You can use the credits already on your account.')}
            </p>
          )}

          <ProjectOverview className="account-projects" onJoin={handleClose} onOpen={openProject} recent={recentProjects} />

          <div className="account-actions">
            {!androidApp && (
              <button className="ms-menu-primary account-actions-main" disabled={isLoading} onClick={openPricingDialog} type="button">
                {t('Get more credits')}
              </button>
            )}
            <button
              aria-expanded={panel === 'gift'}
              className="ms-menu-secondary"
              onClick={() => togglePanel('gift')}
              type="button"
            >
              {t('Gift code')}
            </button>
            {hasBillingAccount && !androidApp && (
              <button className="ms-menu-secondary" disabled={isLoading} onClick={() => openBillingPortal()} type="button">
                {t('Billing')}
              </button>
            )}
            <button
              aria-expanded={panel === 'usage'}
              className="ms-menu-secondary"
              onClick={() => togglePanel('usage')}
              type="button"
            >
              {t('Usage')}
            </button>
          </div>

          {panel === 'gift' && (
            <form className="ms-menu-glass is-gold account-gift" onSubmit={handleRedeem}>
              <span className="ms-menu-sub">
                {email ? t('Enter your six-digit gift code.') : t('Sign in first, then enter your six-digit gift code.')}
              </span>
              <div className="ms-menu-row">
                <input
                  aria-label={t('Six-digit gift code')}
                  autoComplete="one-time-code"
                  className="ms-menu-field account-gift-input"
                  inputMode="numeric"
                  maxLength={6}
                  onChange={(event) => setRedeemCode(event.target.value.replace(/\D/g, ''))}
                  placeholder="123456"
                  value={redeemCode}
                />
                <button className="ms-menu-primary" disabled={!canRedeem} type="submit">
                  {isRedeeming ? t('Redeeming...') : t('Redeem')}
                </button>
              </div>
              {redeemNotice && <p className="ms-menu-message is-success" role="status">{redeemNotice}</p>}
              {redeemError && <p className="ms-menu-message is-error" role="alert">{redeemError}</p>}
            </form>
          )}

          {panel === 'usage' && (
            <div className="ms-menu-glass account-usage">
              <div className="account-usage-head">
                <span className="ms-menu-kicker">{t('Recent usage')}</span>
                {usageRows.length > 0 && (
                  <span className="ms-menu-sub">
                    {t('{completed} complete, {credits} credits', { completed: summary?.usage.completedCount ?? 0, credits: formatCredits(summary?.usage.creditCost ?? 0) })}
                  </span>
                )}
              </div>
              {usageRows.length > 0 ? (
                <ul className="account-usage-rows">
                  {usageRows.map((entry) => (
                    <li key={entry.feature}>
                      <span className="account-usage-feature">
                        <strong>{entry.feature}</strong>
                        <span className="ms-menu-sub">
                          {t('{completed} complete, {credits} credits', { completed: entry.completedCount, credits: formatCredits(entry.creditCost) })}
                        </span>
                      </span>
                      <span className="ms-menu-pill">
                        {entry.pendingCount > 0 ? t('{count} pending', { count: entry.pendingCount }) : t('Done')}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="ms-menu-note">{t('No hosted activity yet. Image, chat and video runs appear here.')}</p>
              )}
            </div>
          )}

          {/* Further account sections (e.g. the cloud projects of this account) go here, each as its own glass panel. */}
          <div className="account-signout">
            <button
              className="ms-menu-link"
              disabled={isLoading}
              onClick={() => isAuthenticated ? void logout() : openAuthDialog()}
              type="button"
            >
              {isAuthenticated ? t('Sign out') : t('Sign in')}
            </button>
          </div>

          {error && <div className="ms-menu-message is-error" role="alert">{error}</div>}
        </div>
      </div>
    </div>
  );
}
