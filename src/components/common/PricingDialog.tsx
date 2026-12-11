import { useCallback, useEffect, useRef, useState } from 'react';
import { useAccountStore } from '../../stores/accountStore';
import { BILLING_PLANS as plans, formatBillingPlanLabel } from '../../services/billingPlans';
import { CLOUD_AI_PRICE_ROWS, CLOUD_EUR_PER_CREDIT, CLOUD_PRICE_BASELINE_PLAN } from '../../services/cloudAiPricing';
import { TERMS_VERSION, WITHDRAWAL_VERSION } from '../../legal/consumerContractTexts';
import {
  CancellationButtonLink,
  CheckoutLegalConsent,
  EMPTY_CHECKOUT_CONSENT,
  isCheckoutConsentComplete,
  type CheckoutConsentState,
} from './CheckoutLegalConsent';
import { detectLegalLang } from './legal/legalLang';
import { MenuDialogHeader } from './MenuDialogHeader';
import { useDialogKeys } from './useDialogKeys';
import './authBillingDialogs.css';
import './menuDialogs.css';
import './PricingDialog.css';
import { formatNumber, t } from '../../i18n';
import { tr } from '../../i18n/rich';

interface PricingDialogProps {
  onClose: () => void;
}

function formatCredits(value: number): string {
  return formatNumber(value);
}

function formatEuro(value: number): string {
  const fractionDigits = value < 0.1 ? 3 : 2;
  return new Intl.NumberFormat('de-DE', {
    currency: 'EUR',
    maximumFractionDigits: fractionDigits,
    minimumFractionDigits: fractionDigits,
    style: 'currency',
  }).format(value);
}

/** Plan price as people say it: "0 €", "4,90 €". */
function formatPlanPrice(value: number): string {
  return new Intl.NumberFormat('de-DE', {
    currency: 'EUR',
    maximumFractionDigits: 2,
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    style: 'currency',
  }).format(value);
}

function planCreditsNote(planId: string): string {
  if (planId === 'free') return 'credits, once';
  if (planId === 'pro') return 'credits a month · priority queue';
  return 'credits a month';
}

export function PricingDialog({ onClose }: PricingDialogProps) {
  const { billingSummary, error, isLoading, openAuthDialog, session, startCheckout } = useAccountStore();
  const [isClosing, setIsClosing] = useState(false);
  const [showAllPrices, setShowAllPrices] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const currentPlanId = billingSummary?.subscription?.planId ?? billingSummary?.plan.id ?? 'free';
  const [selectedPlanId, setSelectedPlanId] = useState(currentPlanId);
  const [legalConsent, setLegalConsent] = useState<CheckoutConsentState>(EMPTY_CHECKOUT_CONSENT);
  const legalLang = detectLegalLang();

  useEffect(() => {
    setSelectedPlanId(currentPlanId);
    setLegalConsent(EMPTY_CHECKOUT_CONSENT);
  }, [currentPlanId]);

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

  const selectedPlan = plans.find((plan) => plan.id === selectedPlanId) ?? plans[0];
  const currentPlan = plans.find((plan) => plan.id === currentPlanId) ?? plans[0];
  const selectedPlanIsCurrent = selectedPlan.id === currentPlanId;
  const cancelScheduled = Boolean(billingSummary?.subscription?.cancelAtPeriodEnd);
  const isAuthenticated = Boolean(session?.authenticated);
  const hasManagedSubscription = Boolean(
    billingSummary?.stripeCustomerId
    && billingSummary.subscription
    && billingSummary.subscription.status !== 'canceled',
  );
  const isDowngradeSelection = hasManagedSubscription
    && (selectedPlan.id === 'free' || selectedPlan.credits < currentPlan.credits);
  const isUpgradeSelection = hasManagedSubscription
    && selectedPlan.id !== 'free'
    && selectedPlan.credits > currentPlan.credits;
  // A paid plan (new subscription or plan change) is a consumer contract: the
  // statements in CheckoutLegalConsent must be ticked before Stripe opens.
  const requiresLegalConsent = isAuthenticated && selectedPlan.id !== 'free' && !selectedPlanIsCurrent;
  const legalConsentComplete = !requiresLegalConsent || isCheckoutConsentComplete(legalConsent);
  const canSubmitSelection = !isLoading && (!isAuthenticated || (!selectedPlanIsCurrent && legalConsentComplete));
  const submitLabel = selectedPlanIsCurrent
    ? cancelScheduled
      ? t('Canceled plan')
      : t('Current plan')
    : isDowngradeSelection && selectedPlan.id === 'free'
      ? t('Downgrade to Free')
    : isDowngradeSelection
      ? t('Downgrade to {plan}', { plan: formatBillingPlanLabel(selectedPlan.id) })
      : isUpgradeSelection
        ? t('Upgrade to {plan}', { plan: formatBillingPlanLabel(selectedPlan.id) })
        : hasManagedSubscription
          ? t('Change to {plan}', { plan: formatBillingPlanLabel(selectedPlan.id) })
          : t('Continue with {plan}', { plan: formatBillingPlanLabel(selectedPlan.id) });
  const primaryCtaLabel = isAuthenticated ? submitLabel : t('Sign up');

  const handleSelectPlan = (planId: string) => {
    if (isLoading) {
      return;
    }

    setSelectedPlanId(planId);
    if (planId !== selectedPlanId) setLegalConsent(EMPTY_CHECKOUT_CONSENT);
  };

  const handleContinue = () => {
    if (!canSubmitSelection) {
      return;
    }

    if (!isAuthenticated) {
      openAuthDialog();
      return;
    }

    void startCheckout(
      selectedPlan.id,
      requiresLegalConsent
        ? {
            immediatePerformanceRequested: legalConsent.immediatePerformanceRequested,
            locale: legalLang,
            termsAccepted: legalConsent.termsAccepted,
            termsVersion: TERMS_VERSION,
            withdrawalPolicyRead: legalConsent.withdrawalPolicyRead,
            withdrawalVersion: WITHDRAWAL_VERSION,
          }
        : undefined,
    );
  };

  return (
    <div className={`whats-new-backdrop ${isClosing ? 'closing' : ''}`} onClick={handleBackdropClick}>
      <div
        ref={dialogRef}
        className="welcome-overlay ms-menu-dialog is-plans pricing-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={t('Plans')}
        tabIndex={-1}
      >
        <MenuDialogHeader kicker={t('Plans')} onClose={handleClose} />

        <div className="ms-menu-body">
          <div className="pricing-plans">
            {plans.map((plan) => {
              const isCurrentPlan = plan.id === currentPlanId;
              const isSelectedPlan = plan.id === selectedPlanId;
              const planLabel = formatBillingPlanLabel(plan.id);

              return (
                <article
                  key={plan.id}
                  className={[
                    'ms-menu-glass',
                    'pricing-plan',
                    `pricing-plan-${plan.id}`,
                    plan.featured ? 'is-gold is-featured' : plan.id === 'starter' ? 'is-blue' : plan.id === 'studio' ? 'is-green' : '',
                    isCurrentPlan ? 'pricing-plan-current' : '',
                    isSelectedPlan ? 'pricing-plan-selected' : '',
                  ].filter(Boolean).join(' ')}
                  onClick={() => handleSelectPlan(plan.id)}
                >
                  <div className="pricing-plan-head">
                    <h3 className="ms-menu-kicker pricing-plan-name">{planLabel}</h3>
                    {isCurrentPlan && (
                      <span className="ms-menu-pill is-gold">{cancelScheduled ? t('Canceled') : t('Current')}</span>
                    )}
                    {!isCurrentPlan && isSelectedPlan && <span className="ms-menu-pill is-blue">{t('New')}</span>}
                    {!isCurrentPlan && !isSelectedPlan && plan.featured && (
                      <span className="ms-menu-pill is-gold">{plan.badge}</span>
                    )}
                  </div>
                  <strong className="ms-menu-big is-gold pricing-plan-credits">{formatCredits(plan.credits)}</strong>
                  <span className="ms-menu-sub">{planCreditsNote(plan.id)}</span>
                  <span className="pricing-plan-price">
                    {formatPlanPrice(plan.priceEurMonthly)}
                    {plan.priceEurMonthly > 0 && <small> {t('/ month')}</small>}
                  </span>
                  {!isCurrentPlan && (
                    <button
                      aria-pressed={isSelectedPlan}
                      className={`${plan.featured ? 'ms-menu-primary' : 'ms-menu-secondary'} ms-menu-wide pricing-plan-choose`}
                      disabled={isLoading}
                      onClick={(event) => {
                        event.stopPropagation();
                        handleSelectPlan(plan.id);
                      }}
                      type="button"
                    >
                      {isSelectedPlan ? t('Selected') : plan.featured ? t('Choose {plan}', { plan: planLabel }) : t('Choose')}
                    </button>
                  )}
                </article>
              );
            })}
          </div>

          {requiresLegalConsent && (
            <CheckoutLegalConsent consent={legalConsent} lang={legalLang} onChange={setLegalConsent} />
          )}

          <div className="pricing-checkout">
            <span className="ms-menu-sub">
              {tr('{plan} selected', { plan: <strong className="pricing-checkout-plan">{formatBillingPlanLabel(selectedPlan.id)}</strong> })}
            </span>
            <button
              className="ms-menu-primary pricing-checkout-submit"
              disabled={!canSubmitSelection}
              onClick={handleContinue}
              type="button"
            >
              {primaryCtaLabel}
            </button>
          </div>

          {error && <div className="ms-menu-message is-error" role="alert">{error}</div>}

          {showAllPrices && (
            <section className="ms-menu-glass pricing-cloud-prices" aria-label={t('Cloud AI prices')}>
              <div className="pricing-cloud-prices-header">
                <div className="pricing-cloud-prices-title">
                  <span className="ms-menu-kicker">{t('All prices')}</span>
                  <span className="ms-menu-sub">
                    {t('Euro estimates use {plan}: {price} / {credits} credits', {
                      plan: formatBillingPlanLabel(CLOUD_PRICE_BASELINE_PLAN.id),
                      price: formatEuro(CLOUD_PRICE_BASELINE_PLAN.priceEurMonthly),
                      credits: formatCredits(CLOUD_PRICE_BASELINE_PLAN.credits),
                    })}
                  </span>
                </div>
                <span className="pricing-cloud-credit-rate">
                  {t('{price} / credit', { price: formatEuro(CLOUD_EUR_PER_CREDIT) })}
                </span>
              </div>

              <div className="pricing-cloud-price-list">
                {CLOUD_AI_PRICE_ROWS.map((row) => (
                  <div key={`${row.category}-${row.name}-${row.note}`} className="pricing-cloud-price-entry">
                    <div className="pricing-cloud-price-main">
                      <span className="pricing-cloud-price-category">{row.category}</span>
                      <strong className="pricing-cloud-price-name">{row.name}</strong>
                      <span className="pricing-cloud-price-note">{row.note}</span>
                    </div>
                    <div className="pricing-cloud-price-values">
                      <strong>{t('{credits} cr / {unit}', { credits: formatCredits(row.credits), unit: row.unit })}</strong>
                      <span>{formatEuro(row.credits * CLOUD_EUR_PER_CREDIT)} / {row.unit}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="pricing-footer">
            <span className="ms-menu-sub">{t('Editing and sharing stay free on every plan.')}</span>
            <span className="pricing-footer-links">
              <button
                aria-expanded={showAllPrices}
                className="ms-menu-link"
                onClick={() => setShowAllPrices((current) => !current)}
                type="button"
              >
                {showAllPrices ? t('Hide prices') : t('All prices')}
              </button>
              <CancellationButtonLink lang={legalLang} />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
