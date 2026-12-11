import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { BillingSummaryResponse } from '../../src/services/cloudApi';
import { PricingDialog } from '../../src/components/common/PricingDialog';
import { useAccountStore } from '../../src/stores/accountStore';

function createBillingSummary(
  planId: 'free' | 'starter' | 'pro' | 'studio',
  options?: { cancelAtPeriodEnd?: boolean },
): BillingSummaryResponse {
  return {
    creditBalance: 4440,
    entitlements: {},
    hostedAIEnabled: true,
    plan: {
      id: planId,
      label: planId.charAt(0).toUpperCase() + planId.slice(1),
      monthlyCredits: planId === 'starter' ? 4500 : planId === 'pro' ? 13500 : planId === 'studio' ? 27000 : 25,
    },
    recentCredits: [],
    stripeCustomerId: planId === 'free' ? null : 'cus_test',
    subscription: planId === 'free' ? null : {
      cancelAtPeriodEnd: options?.cancelAtPeriodEnd ?? false,
      currentPeriodEnd: '2026-05-14T10:16:15.000Z',
      currentPeriodStart: '2026-04-14T10:16:15.000Z',
      id: 'sub_local',
      planId,
      status: 'active',
      stripeSubscriptionId: 'sub_stripe',
      updatedAt: '2026-04-14T10:16:15.000Z',
    },
    usage: {
      byFeature: [],
      completedCount: 0,
      creditCost: 0,
      failedCount: 0,
      pendingCount: 0,
      since: '2026-04-01T00:00:00.000Z',
    },
    user: {
      avatarUrl: null,
      displayName: 'Roman',
      email: 'mail@romankuskowski.de',
      id: 'user_1',
    },
  };
}

describe('PricingDialog', () => {
  beforeEach(() => {
    useAccountStore.setState({
      billingSummary: createBillingSummary('starter'),
      creditBalance: 4440,
      error: null,
      isLoading: false,
      session: { authenticated: true, provider: 'dev' },
      startCheckout: vi.fn().mockResolvedValue(undefined),
    });
  });

  it('marks the active paid plan as selected by default', () => {
    render(<PricingDialog onClose={vi.fn()} />);

    const starterCard = screen.getByText('Starter', { selector: '.pricing-plan-name' }).closest('article');
    const freeCard = screen.getByText('Free', { selector: '.pricing-plan-name' }).closest('article');

    expect(starterCard).not.toBeNull();
    expect(freeCard).not.toBeNull();

    expect(starterCard).toHaveClass('pricing-plan-current');
    expect(starterCard).toHaveClass('pricing-plan-selected');
    expect(within(starterCard!).getByText('Current')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Current plan' })).toBeDisabled();
    expect(freeCard).not.toHaveClass('pricing-plan-selected');
  });

  it('moves the selection highlight when another paid plan is chosen', () => {
    render(<PricingDialog onClose={vi.fn()} />);

    const proCard = screen.getByText('Pro', { selector: '.pricing-plan-name' }).closest('article');
    expect(proCard).not.toBeNull();

    fireEvent.click(proCard!);

    expect(proCard).toHaveClass('pricing-plan-selected');
    expect(within(proCard!).getByText('New')).toBeInTheDocument();
    // A paid plan change is a new consumer contract: the button waits for the
    // three consent statements.
    const upgradeButton = screen.getByRole('button', { name: 'Upgrade to Pro' });
    expect(upgradeButton).toBeDisabled();
    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(3);
    checkboxes.forEach((checkbox) => fireEvent.click(checkbox));
    expect(upgradeButton).toBeEnabled();

    fireEvent.click(upgradeButton);
    const startCheckout = useAccountStore.getState().startCheckout as ReturnType<typeof vi.fn>;
    expect(startCheckout).toHaveBeenCalledWith('pro', expect.objectContaining({
      immediatePerformanceRequested: true,
      termsAccepted: true,
      withdrawalPolicyRead: true,
    }));
  });

  it('shows four plans with the credits big and Pro highlighted', () => {
    render(<PricingDialog onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog', { name: 'Plans' });
    const cards = dialog.querySelectorAll('article');

    expect(cards).toHaveLength(4);
    expect([...dialog.querySelectorAll('.pricing-plan-credits')].map((node) => node.textContent))
      .toEqual(['400', '4,500', '13,500', '27,000']);
    expect(within(cards[0] as HTMLElement).getByText('credits, once')).toBeInTheDocument();
    expect(within(cards[0] as HTMLElement).getByText('0 €')).toBeInTheDocument();
    expect(cards[1]).toHaveTextContent('4,90 € / month');
    expect(cards[2]).toHaveClass('is-featured');
    expect(within(cards[2] as HTMLElement).getByText('Popular')).toBeInTheDocument();
    expect(dialog).not.toHaveTextContent(/images|minutes of video/i);

    fireEvent.click(within(cards[2] as HTMLElement).getByRole('button', { name: 'Choose Pro' }));
    expect(cards[2]).toHaveClass('pricing-plan-selected');
    expect(within(cards[2] as HTMLElement).getByRole('button', { name: 'Selected' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('offers the statutory cancellation button next to the checkout', () => {
    render(<PricingDialog onClose={vi.fn()} />);
    const link = screen.getByRole('link', { name: /Cancel contracts here|Verträge hier kündigen/ });
    expect(link.getAttribute('href')).toMatch(/\/(cancel|kuendigen)$/);
  });

  it('keeps the Cloud AI price list one click away behind All prices', () => {
    render(<PricingDialog onClose={vi.fn()} />);

    expect(screen.queryByLabelText('Cloud AI prices')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'All prices' }));
    const priceList = screen.getByLabelText('Cloud AI prices');

    expect(screen.getByRole('button', { name: 'Hide prices' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(priceList).getByText('Kling 3.0 Standard')).toBeInTheDocument();
    // Kie prices checked 2026-12-11 × 6: Kling std 15.1/s, Nano Banana 2 1K 8, Veo 3.1 Lite 720p 30, Suno 12.
    expect(within(priceList).getByText('90.6 cr / sec')).toBeInTheDocument();
    expect(within(priceList).getByText('48 cr / image')).toBeInTheDocument();
    expect(within(priceList).getByText('Veo 3.1 Lite')).toBeInTheDocument();
    expect(within(priceList).getByText('180 cr / video')).toBeInTheDocument();
    expect(within(priceList).getByText('Suno V6')).toBeInTheDocument();
    expect(within(priceList).getByText('72 cr / request')).toBeInTheDocument();
  });

  it('shows a top sign-up button when no account is loaded', () => {
    const openAuthDialog = vi.fn();
    useAccountStore.setState({
      billingSummary: null,
      creditBalance: 0,
      error: null,
      isLoading: false,
      openAuthDialog,
      session: null,
    });

    render(<PricingDialog onClose={vi.fn()} />);

    const signUpButton = screen.getByRole('button', { name: 'Sign up' });
    expect(signUpButton).toBeEnabled();

    fireEvent.click(signUpButton);

    expect(openAuthDialog).toHaveBeenCalledTimes(1);
  });

  it('allows selecting the free plan as a downgrade target', () => {
    render(<PricingDialog onClose={vi.fn()} />);

    const freeCard = screen.getByText('Free', { selector: '.pricing-plan-name' }).closest('article');
    expect(freeCard).not.toBeNull();

    fireEvent.click(freeCard!);

    expect(freeCard).toHaveClass('pricing-plan-selected');
    expect(within(freeCard!).getByText('New')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Downgrade to Free' })).toBeEnabled();
  });

  it('shows canceled state and end date when the current subscription is set to end', () => {
    useAccountStore.setState({
      billingSummary: createBillingSummary('starter', { cancelAtPeriodEnd: true }),
      creditBalance: 4440,
      error: null,
      isLoading: false,
      session: { authenticated: true, provider: 'dev' },
      startCheckout: vi.fn().mockResolvedValue(undefined),
    });

    render(<PricingDialog onClose={vi.fn()} />);

    const starterCard = screen.getByText('Starter', { selector: '.pricing-plan-name' }).closest('article');
    expect(starterCard).not.toBeNull();

    expect(within(starterCard!).getByText('Canceled')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Canceled plan' })).toBeDisabled();
  });
});
