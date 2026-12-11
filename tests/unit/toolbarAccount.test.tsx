import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ToolbarAccount } from '../../src/components/common/toolbar/ToolbarAccount';
import { resetCreditCoordinatorForTests } from '../../src/services/credits/creditBalanceCoordinator';
import { useAccountStore } from '../../src/stores/accountStore';

type AccountPatch = Partial<ReturnType<typeof useAccountStore.getState>>;

function setAccount(patch: AccountPatch): void {
  useAccountStore.setState({
    billingSummary: null,
    creditBalance: 0,
    creditMeterReference: 0,
    dialog: null,
    isInitialized: true,
    session: null,
    user: null,
    ...patch,
  });
}

describe('ToolbarAccount', () => {
  beforeEach(() => {
    resetCreditCoordinatorForTests();
  });

  afterEach(() => {
    cleanup();
    resetCreditCoordinatorForTests();
  });

  it('shows nothing until the account state is known', () => {
    setAccount({ isInitialized: false });
    const { container } = render(<ToolbarAccount />);

    expect(container).toBeEmptyDOMElement();
  });

  it('shows a clear Sign in button instead of "Free" when signed out', () => {
    setAccount({ session: { authenticated: false } });
    render(<ToolbarAccount />);

    const signIn = screen.getByRole('button', { name: 'Sign in' });
    expect(signIn).toHaveClass('toolbar-sign-in');
    expect(screen.queryByText('Free')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /credits available/i })).not.toBeInTheDocument();

    fireEvent.click(signIn);
    expect(useAccountStore.getState().dialog).toBe('auth');
  });

  it('keeps guest credits visible next to Sign in', () => {
    setAccount({
      creditBalance: 400,
      creditMeterReference: 400,
      session: { authenticated: false, guest: true },
    });
    render(<ToolbarAccount />);

    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /400 credits available/i }));
    expect(useAccountStore.getState().dialog).toBe('account');
  });

  it('shows no credits pill when signed out without guest credits', () => {
    setAccount({ creditBalance: 0, creditMeterReference: 400, session: { authenticated: false, guest: true } });
    render(<ToolbarAccount />);
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /credits available/i })).not.toBeInTheDocument();
    expect(screen.queryByText('credits')).not.toBeInTheDocument();
  });

  it('shows one account button when signed in: the credits pill with the round initial at its end', () => {
    setAccount({
      creditBalance: 42_083,
      creditMeterReference: 50_000,
      session: { authenticated: true, provider: 'magic_link' },
      user: { displayName: 'roman', email: 'user@example.com', id: 'user-1' },
    });
    const { container } = render(<ToolbarAccount />);

    expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    const pill = buttons[0];
    expect(pill).toHaveAccessibleName(/^Account: roman\. .*42.?083 credits available\. Open account\.$/);
    expect(pill.getAttribute('title')).toMatch(/^roman · 42.?083 credits · Open account$/);
    expect(pill).toHaveTextContent('credits');
    const badge = pill.querySelector('.credit-burn-account');
    expect(badge).toHaveTextContent('R');
    // Right end of the pill: right after the credits label.
    expect(pill.querySelector('.credit-burn-unit')?.nextElementSibling).toBe(badge);
    expect(container.querySelector('.toolbar-account-avatar')).toBeNull();

    fireEvent.click(badge!);
    expect(useAccountStore.getState().dialog).toBe('account');
  });

  it('shows the person icon in the pill when the account has no name', () => {
    setAccount({
      creditBalance: 10,
      creditMeterReference: 400,
      session: { authenticated: true, provider: 'magic_link' },
      user: { displayName: '', email: '', id: 'user-2' },
    });
    render(<ToolbarAccount />);

    const pill = screen.getByRole('button', { name: /^Account\. 10 credits available/ });
    expect(pill.querySelector('.credit-burn-account svg')).not.toBeNull();
  });

  it('releases pointer focus from the account pill but keeps keyboard activation focused', () => {
    setAccount({
      creditBalance: 500,
      creditMeterReference: 500,
      session: { authenticated: true, provider: 'magic_link' },
      user: { displayName: 'roman', email: 'user@example.com', id: 'user-1' },
    });
    render(<ToolbarAccount />);
    const pill = screen.getByRole('button', { name: /^Account: roman/ });

    pill.focus();
    fireEvent.click(pill, { detail: 1 });
    expect(pill).not.toHaveFocus();
    expect(useAccountStore.getState().dialog).toBe('account');

    useAccountStore.setState({ dialog: null });
    pill.focus();
    fireEvent.click(pill, { detail: 0 });
    expect(pill).toHaveFocus();
    expect(useAccountStore.getState().dialog).toBe('account');
  });

  it('releases focus after a pointer click but keeps keyboard activation focused', () => {
    setAccount({ session: { authenticated: false } });
    render(<ToolbarAccount />);
    const signIn = screen.getByRole('button', { name: 'Sign in' });

    signIn.focus();
    fireEvent.click(signIn, { detail: 1 });
    expect(signIn).not.toHaveFocus();

    useAccountStore.setState({ dialog: null });
    signIn.focus();
    fireEvent.click(signIn, { detail: 0 });
    expect(signIn).toHaveFocus();
  });
});
