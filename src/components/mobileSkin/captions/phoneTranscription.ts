// Starting speech transcription from the phone with the editor's transcriber (transcribeClip), and
// the state that decides whether it can run: the account session (hosted providers need sign-in
// and credits) and the provider chosen in the editor settings. The editor's transcriber returns
// without a word in a few cases (no file, no sound, another run active); the phone checks those
// first and says so instead of failing silently.

import { hasActiveTranscriptionRun } from '../../../services/transcription/transcriptionRunController';
import { isAudioBearingFile } from '../../../services/transcription/audioPrep';
import { resolveTranscriptionProvider } from '../../../services/transcription/effectiveTranscriptionProvider';
import { Logger } from '../../../services/logger';
import type { TranscriptionProvider } from '../../../stores/settingsStore';
import { useSettingsStore } from '../../../stores/settingsStore';
import { hasHostedAiSession, useAccountStore } from '../../../stores/accountStore';
import { useTimelineStore } from '../../../stores/timeline';
import { t } from '../../../i18n';

const log = Logger.create('PhoneTranscription');

export const PHONE_TRANSCRIPTION_PROVIDERS: readonly { id: TranscriptionProvider; label: string; hosted: boolean; note: string }[] = [
  { id: 'local', label: t('On this phone'), hosted: false, note: t('Local Whisper runs on this device: private, free, slower. The first run downloads the model.') },
  { id: 'hybrid', label: t('Best quality'), hosted: true, note: t('Deepgram text and timing plus OpenAI speakers, with your MasterSelects credits.') },
  { id: 'deepgram', label: t('Deepgram'), hosted: true, note: t('Hosted Deepgram Nova-3, with your MasterSelects credits.') },
  { id: 'openai', label: t('OpenAI Whisper'), hosted: true, note: t('Hosted OpenAI Whisper, with your MasterSelects credits.') },
];

export type PhoneTranscriptionReadiness =
  | { kind: 'ready'; provider: TranscriptionProvider }
  | { kind: 'needs-account'; provider: TranscriptionProvider; reason: string };

export function phoneTranscriptionReadiness(provider: TranscriptionProvider, signedIn: boolean): PhoneTranscriptionReadiness {
  if (resolveTranscriptionProvider(provider, signedIn).kind !== 'needs-session') return { kind: 'ready', provider };
  return {
    kind: 'needs-account',
    provider,
    reason: t('Hosted transcription needs a signed-in account with credits. Sign in (Settings, Account), or switch to "On this phone" to transcribe here for free.'),
  };
}

export function usePhoneTranscriptionReadiness(): PhoneTranscriptionReadiness {
  const provider = useSettingsStore((state) => state.transcriptionProvider);
  const signedIn = useAccountStore((state) => hasHostedAiSession(state.session));
  return phoneTranscriptionReadiness(provider, signedIn);
}

/** Why the editor would not transcribe this clip, or null when it can. */
export function phoneTranscribeBlocker(clipId: string): string | null {
  if (hasActiveTranscriptionRun()) return t('Another transcription is running. Wait for it or cancel it first.');
  const state = useTimelineStore.getState();
  const clip = state.clips.find((candidate) => candidate.id === clipId);
  if (!clip) return t('The clip is no longer on the timeline.');
  if (!clip.file || clip.file.size === 0) return t('{name} has no media file loaded on this device yet (relink or wait for it to load).', { name: clip.name });
  if (!isAudioBearingFile(clip.file)) return t('{name} has no sound to transcribe.', { name: clip.name });
  const readiness = phoneTranscriptionReadiness(useSettingsStore.getState().transcriptionProvider, hasHostedAiSession(useAccountStore.getState().session));
  return readiness.kind === 'needs-account' ? readiness.reason : null;
}

/** Starts the editor's transcription of one clip; resolves when the run ends (status lands on the clip). */
export async function startPhoneTranscription(clipId: string): Promise<string | null> {
  const blocker = phoneTranscribeBlocker(clipId);
  if (blocker) return blocker;
  try {
    const { transcribeClip } = await import('../../../services/clipTranscriber');
    await transcribeClip(clipId, 'auto', { provider: useSettingsStore.getState().transcriptionProvider });
    const clip = useTimelineStore.getState().clips.find((candidate) => candidate.id === clipId);
    if (clip?.transcriptStatus !== 'error') return null;
    return clip.transcriptMessage ? t(clip.transcriptMessage) : t('Transcription failed.');
  } catch (error) {
    log.warn('Transcription failed', error);
    return t('Transcription failed: {error}.', { error: t(error instanceof Error ? error.message : String(error)) });
  }
}

export async function cancelPhoneTranscription(): Promise<void> {
  const { cancelTranscription } = await import('../../../services/clipTranscriber');
  cancelTranscription();
}
