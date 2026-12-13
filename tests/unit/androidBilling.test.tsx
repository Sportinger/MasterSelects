import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountDialogHost } from '../../src/components/common/AccountDialogHost';
// Load the lazy module during test collection so the assertion waits only for React.
import '../../src/components/common/AccountDialog';
import { useAccountStore } from '../../src/stores/accountStore';
import { cloudApi } from '../../src/services/cloudApi';

const original = useAccountStore.getState();
beforeEach(() => {
  Object.defineProperty(window, '__masterselectsAndroid', { configurable: true, value: { bundledEditor: true } });
  useAccountStore.setState({ ...original, isInitialized: true, loadAccountState: vi.fn().mockResolvedValue(undefined) }, true);
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(window, '__masterselectsAndroid');
  useAccountStore.setState(original, true);
  vi.restoreAllMocks();
});

describe('Android beta purchases', () => {
  it('shows account access without purchase controls when pricing is requested', async () => {
    render(<AccountDialogHost />);
    act(() => useAccountStore.getState().openPricingDialog());
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(useAccountStore.getState().dialog).toBe('account');
    expect(screen.queryByRole('button', { name: 'Get more credits' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Billing' })).toBeNull();
    expect(screen.getByText(/Purchases are not available in this Android beta/, { selector: '.ms-menu-note' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Plans' })).toBeNull();
  });
  it('does not send checkout or billing-portal requests even if called directly', async () => {
    const checkout = vi.spyOn(cloudApi.billing, 'checkout');
    const portal = vi.spyOn(cloudApi.billing, 'portal');
    await useAccountStore.getState().startCheckout('pro');
    await useAccountStore.getState().openBillingPortal();
    expect(checkout).not.toHaveBeenCalled();
    expect(portal).not.toHaveBeenCalled();
    expect(useAccountStore.getState().error).toContain('Purchases are not available');
  });
  it('handles a restored pricing dialog without rendering checkout', async () => {
    useAccountStore.setState({ dialog: 'pricing' });
    render(<AccountDialogHost />);
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Plans' })).toBeNull();
  });
});
