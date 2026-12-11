import type { RuntimePlatform } from '../../utils/runtimeDeviceContext';
import { fillText, msg, t, type TextParams } from '../../i18n';

/**
 * One notice per codec and direction: knowing that H.265 cannot be exported
 * says nothing about whether an H.265 clip plays smoothly, so each is
 * dismissed on its own.
 */
export type LinuxCodecNoticeId = 'aac-encode' | 'h265-encode' | 'h265-decode' | 'video-software-decode';

export const LINUX_CODEC_NOTICE_IDS: readonly LinuxCodecNoticeId[] = [
  'aac-encode', 'h265-encode', 'h265-decode', 'video-software-decode',
];

export interface LinuxCodecNoticeDecisionInput {
  platform: RuntimePlatform;
  /** Result of the browser's own capability check for the config actually used. */
  supported: boolean | null | undefined;
  dismissed: boolean;
}

/**
 * Linux only, and only when the browser itself said no. An unknown result
 * (check not finished, API missing on another platform) never shows a notice.
 */
export function shouldShowLinuxCodecNotice({ platform, supported, dismissed }: LinuxCodecNoticeDecisionInput): boolean {
  return platform === 'linux' && supported === false && !dismissed;
}

export interface LinuxCodecNoticeContext {
  /** Codec the export uses instead, e.g. "H.264" after a saved H.265 setting. */
  fallbackCodec?: string;
  /** File name of the clip that is decoded in software. */
  sourceName?: string;
  /** CPU threads the software decoder runs; 1 or unset is the single-thread decoder. */
  softwareThreads?: number;
  /** The FFmpeg export (WebAssembly) can encode AAC in .mov. */
  ffmpegAvailable?: boolean;
}

export interface LinuxCodecNoticeMessage {
  title: string;
  body: string;
}

/** A marked text in the interface language, or in English for the log. */
const say = (english: boolean, text: string, params?: TextParams) => english ? fillText(text, params) : t(text, params);

/**
 * One full sentence per case (the language system cannot join sentence pieces); names and thread counts are filled
 * in. `english` gives the untranslated text for the log.
 */
export function getLinuxCodecNoticeMessage(
  id: LinuxCodecNoticeId,
  context: LinuxCodecNoticeContext = {},
  english = false,
): LinuxCodecNoticeMessage {
  const name = context.sourceName;
  switch (id) {
    case 'aac-encode':
      return {
        title: say(english, msg('AAC audio is not available in this browser on Linux.')),
        body: context.ffmpegAvailable === false
          ? say(english, msg('This MP4 export uses Opus audio in MP4 instead, which some players and editors (e.g. QuickTime) cannot open. For AAC, use Chrome on Windows or macOS.'))
          : say(english, msg('This MP4 export uses Opus audio in MP4 instead, which some players and editors (e.g. QuickTime) cannot open. For AAC, choose the .mov container (FFmpeg export with AAC audio), or use Chrome on Windows or macOS.')),
      };
    case 'h265-encode':
      return {
        title: say(english, msg('H.265 (HEVC) encoding is not available in this browser on Linux.')),
        body: context.fallbackCodec
          ? say(english, msg('The selected H.265 setting cannot be used here, so this export uses {codec}. Choose H.264, VP9 or AV1 instead (the FFmpeg export has no H.265 either), or use Chrome on Windows or macOS.'), { codec: context.fallbackCodec })
          : say(english, msg('Choose H.264, VP9 or AV1 instead (the FFmpeg export has no H.265 either), or use Chrome on Windows or macOS.')),
      };
    case 'h265-decode': {
      const threads = context.softwareThreads ?? 1;
      return {
        title: say(english, msg('H.265 (HEVC) decoding is not available in this browser on Linux.')),
        body: threads > 1
          ? name
            ? say(english, msg('"{name}" is decoded in software on {threads} CPU threads instead, which needs more CPU than hardware decoding. If playback stutters, convert it to H.264, or use Chrome on Windows or macOS.'), { name, threads })
            : say(english, msg('This clip is decoded in software on {threads} CPU threads instead, which needs more CPU than hardware decoding. If playback stutters, convert it to H.264, or use Chrome on Windows or macOS.'), { threads })
          : name
            ? say(english, msg('"{name}" is decoded in software instead, so playback and export are slower. For smooth editing, convert it to H.264, or use Chrome on Windows or macOS.'), { name })
            : say(english, msg('This clip is decoded in software instead, so playback and export are slower. For smooth editing, convert it to H.264, or use Chrome on Windows or macOS.')),
      };
    }
    case 'video-software-decode':
      return {
        title: say(english, msg('No hardware video decoder for this video in this browser on Linux.')),
        body: name
          ? say(english, msg('"{name}" is decoded in software for proxies and scene-cut scans, which takes longer and uses more CPU. Enable VA-API video decoding in Chrome if your GPU supports this codec, or use Chrome on Windows or macOS.'), { name })
          : say(english, msg('This video is decoded in software for proxies and scene-cut scans, which takes longer and uses more CPU. Enable VA-API video decoding in Chrome if your GPU supports this codec, or use Chrome on Windows or macOS.')),
      };
  }
}
