import type { TranscriptionProvider } from '../../stores/settings/settingsOptions';

/**
 * The one place that decides which transcription service actually runs.
 *
 * The user's choice is binding: Local Whisper stays on this device even with a
 * guest or account session, so no sound is sent to a service the user deselected
 * and no credits are spent. A hosted choice without a hosted session, or with a
 * known empty credit balance, is blocked with a reason instead of silently falling
 * back to another service or opening the pricing page.
 */
export type TranscriptionBlock = 'needs-session' | 'needs-credits';

export type EffectiveTranscription =
  | { kind: 'ready'; provider: TranscriptionProvider; hosted: boolean; label: string }
  | { kind: TranscriptionBlock; provider: TranscriptionProvider; hosted: true; label: string; reason: string };

export const TRANSCRIPTION_PROVIDER_LABELS: Record<TranscriptionProvider, string> = {
  local: 'Local Whisper',
  openai: 'OpenAI Whisper',
  deepgram: 'Deepgram',
  hybrid: 'Best Quality: Deepgram + OpenAI',
};

export const HOSTED_TRANSCRIPTION_NEEDS_SESSION_MESSAGE =
  'Hosted transcription needs MasterSelects credits. Get credits, or choose Local Whisper to transcribe on this device for free.';

export function hostedTranscriptionNeedsCreditsMessage(label: string): string {
  return `No MasterSelects credits left for ${label}. Get credits, or choose Local Whisper to transcribe on this device for free.`;
}

export function isHostedTranscriptionProvider(provider: TranscriptionProvider): boolean {
  return provider !== 'local';
}

/** The credit balance only when the account answered; null while unknown. */
export function knownHostedCreditBalance(account: {
  isInitialized: boolean;
  billingSummary: unknown;
  creditBalance: number;
}): number | null {
  return account.isInitialized && account.billingSummary ? account.creditBalance : null;
}

export function resolveTranscriptionProvider(
  selected: TranscriptionProvider,
  hasHostedSession: boolean,
  creditBalance: number | null = null,
): EffectiveTranscription {
  const label = TRANSCRIPTION_PROVIDER_LABELS[selected];
  if (!isHostedTranscriptionProvider(selected)) {
    return { kind: 'ready', provider: selected, hosted: false, label };
  }
  if (!hasHostedSession) {
    return { kind: 'needs-session', provider: selected, hosted: true, label, reason: HOSTED_TRANSCRIPTION_NEEDS_SESSION_MESSAGE };
  }
  if (creditBalance !== null && creditBalance <= 0) {
    return { kind: 'needs-credits', provider: selected, hosted: true, label, reason: hostedTranscriptionNeedsCreditsMessage(label) };
  }
  return { kind: 'ready', provider: selected, hosted: true, label };
}

/**
 * The service an agent or workflow start uses: Best Quality by default, but a user
 * who chose Local Whisper keeps their sound on this device here as well.
 */
export function agentTranscriptionProvider(selected: TranscriptionProvider): TranscriptionProvider {
  return selected === 'local' ? 'local' : 'hybrid';
}

/** How a tool result names the service that runs. */
export function agentTranscriptionProviderName(provider: TranscriptionProvider): 'local-whisper' | 'best-quality' {
  return provider === 'local' ? 'local-whisper' : 'best-quality';
}

/** Short names for tight buttons, such as the Analysis Transcribe pill. */
export const TRANSCRIPTION_PROVIDER_SHORT_LABELS: Record<TranscriptionProvider, string> = {
  local: 'Local Whisper',
  openai: 'OpenAI',
  deepgram: 'Deepgram',
  hybrid: 'Best Quality',
};
