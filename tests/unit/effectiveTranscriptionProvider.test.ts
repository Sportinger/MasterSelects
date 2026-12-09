import { describe, expect, it } from 'vitest';
import {
  agentTranscriptionProvider,
  HOSTED_TRANSCRIPTION_NEEDS_SESSION_MESSAGE,
  knownHostedCreditBalance,
  resolveTranscriptionProvider,
} from '../../src/services/transcription/effectiveTranscriptionProvider';
import type { TranscriptionProvider } from '../../src/stores/settings/settingsOptions';

const HOSTED: TranscriptionProvider[] = ['openai', 'deepgram', 'hybrid'];

describe('resolveTranscriptionProvider', () => {
  it.each([
    [false, null], [true, null], [true, 0], [true, 500], [false, 0],
  ] as const)('keeps Local Whisper local (session %s, credits %s)', (session, credits) => {
    expect(resolveTranscriptionProvider('local', session, credits)).toEqual({
      kind: 'ready', provider: 'local', hosted: false, label: 'Local Whisper',
    });
  });

  it.each(HOSTED)('runs %s hosted with a session and credits or an unknown balance', (provider) => {
    for (const credits of [500, null]) {
      const result = resolveTranscriptionProvider(provider, true, credits);
      expect(result).toMatchObject({ kind: 'ready', provider, hosted: true });
    }
  });

  it.each(HOSTED)('blocks %s without a session instead of switching service', (provider) => {
    for (const credits of [null, 0, 500]) {
      expect(resolveTranscriptionProvider(provider, false, credits)).toMatchObject({
        kind: 'needs-session', provider, hosted: true, reason: HOSTED_TRANSCRIPTION_NEEDS_SESSION_MESSAGE,
      });
    }
  });

  it.each(HOSTED)('blocks %s with a session but no credits and names both ways out', (provider) => {
    const result = resolveTranscriptionProvider(provider, true, 0);
    expect(result).toMatchObject({ kind: 'needs-credits', provider, hosted: true });
    expect(result.kind !== 'ready' && result.reason).toMatch(/Get credits.*Local Whisper/);
  });

  it('only trusts a credit balance the account actually answered', () => {
    expect(knownHostedCreditBalance({ isInitialized: false, billingSummary: null, creditBalance: 0 })).toBeNull();
    expect(knownHostedCreditBalance({ isInitialized: true, billingSummary: null, creditBalance: 0 })).toBeNull();
    expect(knownHostedCreditBalance({ isInitialized: true, billingSummary: {}, creditBalance: 0 })).toBe(0);
  });

  it('lets agents use Best Quality unless the user chose Local Whisper', () => {
    expect(agentTranscriptionProvider('local')).toBe('local');
    for (const provider of HOSTED) expect(agentTranscriptionProvider(provider)).toBe('hybrid');
  });
});
