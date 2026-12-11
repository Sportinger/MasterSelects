/**
 * One place that asks the browser which VideoDecoder config it can run.
 *
 * `hardwareAcceleration: 'prefer-hardware'` is only a preference, but
 * `VideoDecoder.isConfigSupported` answers it strictly: Chrome on Linux without
 * VA-API reports H.264, VP9 and AV1 as unsupported for 'prefer-hardware' and
 * supported for 'no-preference' and 'prefer-software'. A caller that only asks
 * for hardware therefore fails on such machines although software decoding works.
 */

type DecoderSupportCheck = (config: VideoDecoderConfig) => Promise<Pick<VideoDecoderSupport, 'supported'>>;

const ACCELERATION_ORDER: readonly HardwareAcceleration[] = ['prefer-hardware', 'no-preference', 'prefer-software'];

export interface SupportedVideoDecoderConfig {
  config: VideoDecoderConfig;
  /** The preferred hardware decoder was unavailable; the browser decodes this in software (slower). */
  softwareFallback: boolean;
}

export interface FindSupportedVideoDecoderConfigOptions {
  /** Tried first; the other modes follow as fallbacks. Default 'prefer-hardware'. */
  preferred?: HardwareAcceleration;
  /** Injected for tests and non-window scopes; defaults to the global VideoDecoder. */
  isConfigSupported?: DecoderSupportCheck;
}

function defaultSupportCheck(): DecoderSupportCheck | null {
  return typeof VideoDecoder !== 'undefined' && typeof VideoDecoder.isConfigSupported === 'function'
    ? config => VideoDecoder.isConfigSupported(config)
    : null;
}

/**
 * The first supported config, trying every candidate with the preferred
 * acceleration before any candidate with a fallback acceleration, so a machine
 * with a hardware decoder keeps the result it had before. Returns null when no
 * candidate is supported in any mode (or WebCodecs is missing).
 */
export async function findSupportedVideoDecoderConfig(
  candidates: readonly VideoDecoderConfig[],
  options: FindSupportedVideoDecoderConfigOptions = {},
): Promise<SupportedVideoDecoderConfig | null> {
  const check = options.isConfigSupported ?? defaultSupportCheck();
  if (!check) return null;
  const preferred = options.preferred ?? 'prefer-hardware';
  const modes = [preferred, ...ACCELERATION_ORDER.filter(mode => mode !== preferred)];
  for (const hardwareAcceleration of modes) {
    for (const candidate of candidates) {
      const config: VideoDecoderConfig = { ...candidate, hardwareAcceleration };
      try {
        if ((await check(config)).supported) {
          return {
            config,
            softwareFallback: preferred === 'prefer-hardware' && hardwareAcceleration !== 'prefer-hardware',
          };
        }
      } catch {
        // An invalid config throws instead of answering; try the next one.
      }
    }
  }
  return null;
}
