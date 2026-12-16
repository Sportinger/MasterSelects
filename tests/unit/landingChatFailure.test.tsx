import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LandingPage } from '../../src/marketing/LandingPage';
import { describeLandingChatFailure, reportLandingChatFailure } from '../../src/marketing/landingChatFailure';
import { HostedChatAccessError } from '../../src/services/flashboard/hostedChatAccess';
import { DirectModelUnavailableError } from '../../src/services/flashboard/FlashBoardDirectModelAvailability';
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

  // Production 3.7.6: a guest asked to sign in arrived as the error group "Slow is not available on this
  // server right now. Sign in to use another model." (stage landing_chat_access).
  it('logs a guest without access as a warning with mode and reason, never as an error report or with the prompt', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    Logger.enable('LandingChat');
    Logger.clear();
    reportLandingChatFailure('auto', new HostedChatAccessError('sign-in'));
    expect(diagnostics.reportRuntimeError).not.toHaveBeenCalled();
    expect(Logger.getBuffer('ERROR')).toEqual([]);
    expect(JSON.stringify(warn.mock.calls)).toContain('AI task needs access');
    expect(JSON.stringify(warn.mock.calls)).toContain('sign-in');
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

// Direct asks Slow. When the server account lacks it, a guest is not moved to another model (cost) but asked
// to sign in; the sentence stands once, as the error message in the conversation, with the Sign in button.
describe('start page Direct when Slow is not available for a guest', () => {
  const sentence = 'Slow is not available on this server right now. Sign in to use another model.';

  it('shows the sentence once (in the conversation), keeps the screen-reader status and offers Sign in', async () => {
    const openAuthDialog = vi.fn();
    useAccountStore.setState({ openAuthDialog });
    const onOpenDirectChat = vi.fn().mockRejectedValue(new HostedChatAccessError('sign-in', sentence));
    render(<LandingPage onOpenDirectChat={onOpenDirectChat} selectedProjectId="project-1" directMessages={[
      { id: 'u', role: 'user', text: 'Schneide.', createdAt: 1 },
      { id: 'a', role: 'assistant', text: sentence, isError: true, createdAt: 2 },
    ] as never} />);

    fireEvent.change(screen.getByLabelText('Message for AI Chat'), { target: { value: 'Schneide.' } });
    fireEvent.submit(screen.getByLabelText('Message for AI Chat').closest('form')!);

    await waitFor(() => expect(document.getElementById('landing-chat-status')).toHaveTextContent(sentence));
    expect(screen.getAllByText(sentence)).toHaveLength(2); // the conversation and the visually hidden status
    expect(document.querySelector('.landing-import-announcement')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(openAuthDialog).toHaveBeenCalledTimes(1);
  });

  it('reports a model the server lacks as no error: the transport already logged it', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = new DirectModelUnavailableError('codex', 'Slow is not available on this server right now. Choose another model in the chat of the editor.');
    expect(describeLandingChatFailure(error)).toEqual({ message: error.message });
    reportLandingChatFailure('direct', error);
    expect(diagnostics.reportRuntimeError).not.toHaveBeenCalled();
  });
});
