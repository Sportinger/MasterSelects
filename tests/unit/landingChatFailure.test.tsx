import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LandingPage } from '../../src/marketing/LandingPage';
import { describeLandingChatFailure, reportLandingChatFailure } from '../../src/marketing/landingChatFailure';
import { HostedChatAccessError } from '../../src/services/flashboard/hostedChatAccess';
import { Logger } from '../../src/services/logger';
import { useAccountStore } from '../../src/stores/accountStore';

const diagnostics = vi.hoisted(() => ({ reportRuntimeError: vi.fn() }));
vi.mock('../../src/services/diagnostics/diagnosticReporter', () => ({
  reportRuntimeError: diagnostics.reportRuntimeError,
}));
vi.mock('../../src/components/preview', () => ({ Preview: () => null }));

afterEach(() => {
  cleanup();
  diagnostics.reportRuntimeError.mockClear();
  vi.restoreAllMocks();
});

describe('start page AI failure text', () => {
  it('names the access problem and offers the matching action', () => {
    expect(describeLandingChatFailure(new HostedChatAccessError('sign-in')))
      .toEqual({ message: 'Sign in to use AI chat.', action: 'sign-in' });
    expect(describeLandingChatFailure(new HostedChatAccessError('plan')))
      .toEqual({ message: 'Free AI credits are unavailable. Choose a plan to continue.', action: 'pricing' });
  });

  it('shows the real reason of other failures as one sentence, unwrapping provider JSON', () => {
    expect(describeLandingChatFailure(new Error('Kernel timed out.')).message)
      .toBe('The AI task could not be completed: Kernel timed out.');
    expect(describeLandingChatFailure(new Error(
      '400 {"error":{"message":"The model gpt-x does not exist","code":"model_not_found"}}',
    )).message).toBe('The AI task could not be completed: The model gpt-x does not exist');
    expect(describeLandingChatFailure(new Error('')).message).toBe('The AI task could not be completed.');
  });

  it('logs and reports the mode and reason, never the prompt', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    Logger.enable('LandingChat');
    reportLandingChatFailure('auto', new HostedChatAccessError('sign-in'));
    expect(diagnostics.reportRuntimeError).toHaveBeenCalledWith(expect.objectContaining({
      component: 'LandingChat',
      extra: { mode: 'auto', reason: 'sign-in' },
      stage: 'landing_chat_access',
    }));
    expect(JSON.stringify(warn.mock.calls)).toContain('AI task needs access');
    expect(JSON.stringify([warn.mock.calls, diagnostics.reportRuntimeError.mock.calls])).not.toContain('secret prompt');
  });
});

describe('start page Auto failure', () => {
  it('shows the sign-in reason with a Sign in button instead of the blanket text', async () => {
    const openAuthDialog = vi.fn();
    useAccountStore.setState({ openAuthDialog });
    const onOpenChat = vi.fn().mockRejectedValue(new HostedChatAccessError('sign-in'));
    render(<LandingPage onOpenChat={onOpenChat} selectedProjectId="project-1" />);

    fireEvent.change(screen.getByLabelText('Message for AI Chat'), { target: { value: 'secret prompt' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create with AI' }));

    await waitFor(() => expect(document.getElementById('landing-chat-status')).toHaveTextContent('Sign in to use AI chat.'));
    expect(screen.queryByText(/could not be completed/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(openAuthDialog).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(diagnostics.reportRuntimeError.mock.calls)).not.toContain('secret prompt');
  });
});
