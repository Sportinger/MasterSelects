import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountDialog } from '../../src/components/common/AccountDialog';
import { cloudApi } from '../../src/services/cloudApi';
import type { BillingSummaryResponse } from '../../src/services/cloud/apiContracts';
import { useAccountStore } from '../../src/stores/accountStore';

const original = useAccountStore.getState();

function summary(patch: Partial<BillingSummaryResponse> = {}): BillingSummaryResponse {
  return {
    creditBalance: 42_083,
    creditMeterReference: 50_000,
    entitlements: {},
    hostedAIEnabled: true,
    plan: { id: 'pro', label: 'Pro', monthlyCredits: 13_500 },
    recentCredits: [],
    stripeCustomerId: null,
    subscription: null,
    usage: {
      byFeature: [{ completedCount: 3, creditCost: 144, failedCount: 0, feature: 'AI image', pendingCount: 0 }],
      completedCount: 3,
      creditCost: 144,
      failedCount: 0,
      pendingCount: 0,
      since: '2026-12-01T00:00:00.000Z',
    },
    user: { avatarUrl: null, displayName: 'Roman', email: 'roman@example.com', id: 'user-1' },
    ...patch,
  };
}

function setAccount(patch: Partial<ReturnType<typeof useAccountStore.getState>> = {}): void {
  useAccountStore.setState({
    ...original,
    billingSummary: summary(),
    dialog: 'account',
    isInitialized: true,
    loadAccountState: vi.fn().mockResolvedValue(undefined),
    session: { authenticated: true, provider: 'google' },
    ...patch,
  }, true);
}

beforeEach(() => setAccount());
afterEach(() => {
  cleanup();
  useAccountStore.setState(original, true);
});

describe('AccountDialog', () => {
  it('enables account actions after a successful local sign-in', async () => {
    setAccount({ dialog: 'auth' });
    const devLogin = vi.spyOn(cloudApi.auth, 'devLogin').mockResolvedValue({
      nextStep: 'done',
      ok: true,
      plan: 'pro',
      session: { authenticated: true, provider: 'google' },
      user: summary().user,
    });
    try {
      await useAccountStore.getState().devLogin('pro');
      expect(useAccountStore.getState().dialog).toBe('account');
      render(<AccountDialog onClose={() => {}} />);
      expect(screen.getByRole('button', { name: 'Get more credits' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled();
    } finally {
      devLogin.mockRestore();
    }
  });

  it('shows the credits next to the plan, and the person in the header', () => {
    render(<AccountDialog onClose={() => {}} />);
    const dialog = screen.getByRole('dialog', { name: 'Account' });

    expect(dialog.querySelector('.ms-menu-big.is-gold')).toHaveTextContent('42,083');
    expect(within(dialog).getByText('Pro')).toBeInTheDocument();
    expect(within(dialog).getByText('No active subscription')).toBeInTheDocument();
    expect(within(dialog).getByText('Roman')).toBeInTheDocument();
    expect(within(dialog).getByText('roman@example.com')).toBeInTheDocument();
    expect(document.activeElement).toBe(dialog);
  });

  it('has one main action that opens the plans', () => {
    render(<AccountDialog onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Get more credits' }));
    expect(useAccountStore.getState().dialog).toBe('pricing');
  });

  it('shows Billing only with a billing account', () => {
    const openBillingPortal = vi.fn().mockResolvedValue(undefined);
    setAccount({ openBillingPortal });
    const { unmount } = render(<AccountDialog onClose={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Billing' })).toBeNull();
    unmount();

    setAccount({ billingSummary: summary({ stripeCustomerId: 'cus_1' }), openBillingPortal });
    render(<AccountDialog onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Billing' }));
    expect(openBillingPortal).toHaveBeenCalledOnce();
  });

  it('opens the gift code and usage panels from their buttons', () => {
    render(<AccountDialog onClose={() => {}} />);
    const gift = screen.getByRole('button', { name: 'Gift code' });
    expect(screen.queryByLabelText('Six-digit gift code')).toBeNull();

    fireEvent.click(gift);
    expect(gift).toHaveAttribute('aria-expanded', 'true');
    fireEvent.change(screen.getByLabelText('Six-digit gift code'), { target: { value: '12a3456' } });
    expect(screen.getByLabelText('Six-digit gift code')).toHaveValue('123456');
    expect(screen.getByRole('button', { name: 'Redeem' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Usage' }));
    expect(screen.queryByLabelText('Six-digit gift code')).toBeNull();
    expect(screen.getByText('AI image')).toBeInTheDocument();
    expect(screen.getByText('3 complete, 144 credits', { selector: '.account-usage-feature span' })).toBeInTheDocument();
  });

  it('opens the gift code panel at once for a gift link', () => {
    render(<AccountDialog initialRedeemCode="654321" onClose={() => {}} />);
    expect(screen.getByLabelText('Six-digit gift code')).toHaveValue('654321');
    expect(screen.getByRole('button', { name: 'Gift code' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('keeps Sign out for an account and Sign in for a guest', () => {
    const logout = vi.fn().mockResolvedValue(undefined);
    setAccount({ logout });
    const { unmount } = render(<AccountDialog onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(logout).toHaveBeenCalledOnce();
    unmount();

    setAccount({ billingSummary: summary({ user: null }), session: { authenticated: false, guest: true } });
    render(<AccountDialog onClose={() => {}} />);
    expect(screen.getByText('Guest')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Gift code' }));
    expect(screen.getByText('Sign in first, then enter your six-digit gift code.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(useAccountStore.getState().dialog).toBe('auth');
  });
});
