// Audio sources of a Live Notes analysis, each opened as a MediaStream:
// - input:  an audio interface / microphone (getUserMedia, raw: no echo
//           cancellation, noise suppression or AGC; as many channels as the
//           browser delivers, so one channel of a multichannel interface can
//           be analysed),
// - tab:    a browser tab with "Share tab audio" (getDisplayMedia; the video
//           track is stopped at once, only the sound is used),
// - track:  the post-fader audio of a timeline track (trackTap),
// - master: the editor's master bus (masterTap).

import { acquireMasterTapTrack } from '../audio/routing/masterTap';
import { acquireTrackTapTrack } from '../audio/routing/trackTap';
import type { LivePitchAnalysisSettings } from './livePitchTypes';
import { msg } from '../../i18n';

export interface LivePitchSourceHandle {
  stream: MediaStream;
  /** Channels the browser reports for the audio track (the worklet reports the real count later). */
  channelCount: number;
  label: string;
  release(): void;
}

export const TAB_AUDIO_MISSING_MESSAGE = msg(
  'No audio: pick a tab in Chrome\'s share dialog and tick "Share tab audio". On Linux, Chrome delivers sound only for tabs, not for windows or the entire screen.',
);

function audioTrackOf(stream: MediaStream): MediaStreamTrack | null {
  return stream.getAudioTracks()[0] ?? null;
}

function reportedChannels(track: MediaStreamTrack, fallback: number): number {
  const count = track.getSettings?.().channelCount;
  return typeof count === 'number' && count > 0 ? count : fallback;
}

function stopAll(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}

async function openInput(deviceId: string): Promise<LivePitchSourceHandle> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error(msg('This browser cannot open audio inputs.'));
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: { ideal: 32 },
    },
    video: false,
  });
  const track = audioTrackOf(stream);
  if (!track) {
    stopAll(stream);
    throw new Error(msg('The input delivered no audio track.'));
  }
  return {
    stream,
    channelCount: reportedChannels(track, 1),
    label: track.label || msg('Audio input'),
    release: () => stopAll(stream),
  };
}

async function openTab(): Promise<LivePitchSourceHandle> {
  if (!navigator.mediaDevices?.getDisplayMedia) throw new Error(msg('This browser cannot capture tabs.'));
  const options = {
    video: true,
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      suppressLocalAudioPlayback: false,
    },
    preferCurrentTab: false,
    selfBrowserSurface: 'exclude',
    surfaceSwitching: 'include',
    systemAudio: 'include',
  } as DisplayMediaStreamOptions;
  const stream = await navigator.mediaDevices.getDisplayMedia(options);
  const track = audioTrackOf(stream);
  // Only the sound is analysed; the picture is not needed.
  stream.getVideoTracks().forEach((video) => {
    video.stop();
    stream.removeTrack(video);
  });
  if (!track) {
    stopAll(stream);
    throw new Error(TAB_AUDIO_MISSING_MESSAGE);
  }
  return {
    stream,
    channelCount: reportedChannels(track, 2),
    label: track.label || msg('Tab audio'),
    release: () => stopAll(stream),
  };
}

function openTap(acquired: { track: MediaStreamTrack; release(): void } | null, label: string): LivePitchSourceHandle {
  if (!acquired) throw new Error(msg('The editor\'s audio routing is not ready yet.'));
  return {
    stream: new MediaStream([acquired.track]),
    channelCount: 2,
    label,
    release: () => acquired.release(),
  };
}

export async function openLivePitchSource(
  settings: Pick<LivePitchAnalysisSettings, 'source' | 'deviceId' | 'trackId'>,
  trackName?: string,
): Promise<LivePitchSourceHandle> {
  switch (settings.source) {
    case 'input':
      return openInput(settings.deviceId);
    case 'tab':
      return openTab();
    case 'track':
      if (!settings.trackId) throw new Error(msg('No track selected.'));
      return openTap(acquireTrackTapTrack(settings.trackId), `Track ${trackName ?? settings.trackId}`);
    case 'master':
      return openTap(acquireMasterTapTrack(), msg('Master'));
  }
}

export async function listAudioInputDevices(): Promise<Array<{ deviceId: string; label: string }>> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((device) => device.kind === 'audioinput')
    .map((device, index) => ({ deviceId: device.deviceId, label: device.label || `Input ${index + 1}` }));
}

/**
 * Asks once for microphone access so that the browser lists every audio input with its name.
 * Before that, Chrome reports a single unnamed input, and the Input menu could only offer the
 * default. The opened stream is closed again at once.
 */
export async function requestAudioInputAccess(): Promise<void> {
  if (!navigator.mediaDevices?.getUserMedia) return;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  stream.getTracks().forEach((track) => track.stop());
}
