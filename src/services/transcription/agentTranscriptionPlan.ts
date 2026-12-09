import { hasHostedAiSession, type AccountState } from '../../stores/accountStore';
import type { TranscriptionProvider } from '../../stores/settings/settingsOptions';
import {
  agentTranscriptionProvider,
  knownHostedCreditBalance,
  resolveTranscriptionProvider,
  type EffectiveTranscription,
} from './effectiveTranscriptionProvider';

/**
 * The service an AI tool or workflow would start right now: Best Quality unless the
 * user chose Local Whisper, checked against session and credits before anything runs,
 * so a tool can report the reason instead of claiming a run that is then blocked.
 */
export function resolveAgentTranscription(
  selected: TranscriptionProvider,
  account: Pick<AccountState, 'session' | 'isInitialized' | 'billingSummary' | 'creditBalance'>,
): EffectiveTranscription {
  return resolveTranscriptionProvider(
    agentTranscriptionProvider(selected),
    hasHostedAiSession(account.session),
    knownHostedCreditBalance(account),
  );
}

/** Tool error text for a blocked start; the agent should pass the two ways forward on. */
export function blockedAgentTranscriptionError(plan: Exclude<EffectiveTranscription, { kind: 'ready' }>): string {
  return `Transcription did not start (${plan.kind}). ${plan.reason} Tell the user this; do not retry until they get credits or choose Local Whisper in Transcription settings.`;
}
