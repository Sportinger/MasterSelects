import { render, screen, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthDialog } from '../../src/components/common/AuthDialog';

const login = vi.fn();
const account = { error: null as string | null, isLoading: false, notice: null as string | null };
vi.mock('../../src/stores/accountStore', () => ({ useAccountStore: () => ({ login, devLogin: vi.fn(), ...account }) }));

afterEach(() => {
  Reflect.deleteProperty(window, '__masterselectsAndroid');
  login.mockClear();
  account.error = null;
  account.notice = null;
});

function currentStep(): string | null {
  return screen.getByRole('list', { name: 'Sign-in steps' }).querySelector('[aria-current="step"]')?.textContent ?? null;
}

describe('Sign-in dialog', () => {
  it('starts at step 1 with the email, then Google, with the keyboard starting in the dialog', () => {
    render(<AuthDialog onClose={() => {}} />);
    const google = screen.getByRole('button', { name: 'Continue with Google' });
    const email = screen.getByPlaceholderText('you@example.com');
    expect(currentStep()).toBe('1 Email');
    expect(email.compareDocumentPosition(google)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(document.activeElement).toBe(screen.getByRole('dialog', { name: 'Sign in or create account' }));
    expect(screen.getByRole('list', { name: 'What you get' })).toHaveTextContent('Edit together');
    expect(screen.getByRole('list', { name: 'What you get' })).toHaveTextContent('400 credits');
    expect(screen.getByText('Free. No password. New accounts are created automatically.')).toBeInTheDocument();
    fireEvent.click(google);
    expect(login).toHaveBeenCalledWith({ email: '', provider: 'google' });
  });

  it('shows step 2 after the link is sent, and lets the person resend or change the email', () => {
    const { rerender } = render(<AuthDialog onClose={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'editor@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send link' }));
    expect(login).toHaveBeenCalledWith({ email: 'editor@example.com', provider: 'magic_link' });

    account.notice = 'Sign-in link sent.';
    rerender(<AuthDialog onClose={() => {}} />);
    expect(currentStep()).toBe('2 Open the link');
    expect(screen.getByRole('status')).toHaveTextContent('Open the link in your email');
    expect(screen.getByRole('status')).toHaveTextContent('editor@example.com');
    expect(screen.queryByPlaceholderText('you@example.com')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Send again' }));
    expect(login).toHaveBeenLastCalledWith({ email: 'editor@example.com', provider: 'magic_link' });

    fireEvent.click(screen.getByRole('button', { name: 'Use another email' }));
    expect(currentStep()).toBe('1 Email');
    expect(screen.getByPlaceholderText('you@example.com')).toHaveValue('editor@example.com');
  });

  it('stays on step 1 and shows the error when sending fails', () => {
    account.notice = 'Sign-in link sent.';
    account.error = 'The sign-in email could not be sent.';
    render(<AuthDialog onClose={() => {}} />);
    expect(currentStep()).toBe('1 Email');
    expect(screen.getByRole('alert')).toHaveTextContent('could not be sent');
  });

  it('sends email links and opens the native link dialog in the packaged app', () => {
    const openEmailSignInLink = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window, '__masterselectsAndroid', { configurable: true, value: { openEmailSignInLink } });
    render(<AuthDialog onClose={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByPlaceholderText('you@example.com'));
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'editor@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send link' }));
    expect(login).toHaveBeenCalledWith({ email: 'editor@example.com', provider: 'magic_link' });
    fireEvent.click(screen.getByRole('button', { name: 'Open email sign-in link' }));
    expect(openEmailSignInLink).toHaveBeenCalledOnce();
  });

  it('closes with the round Close button', () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    render(<AuthDialog onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    vi.advanceTimersByTime(250);
    expect(onClose).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });
});
