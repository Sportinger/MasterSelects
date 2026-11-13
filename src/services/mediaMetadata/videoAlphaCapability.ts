// Whether a video's pixels can be transparent.
//
// The container probe (mediabunny `canBeTransparent()`) only inspects VP8/VP9
// alpha side data and answers `false` for every other codec, including ProRes
// 4444 and HAP Alpha, which carry a real alpha channel. Occlusion culling treats
// `false` as "opaque" and drops every track beneath such a clip, so the probe's
// `false` is trusted only where it is meaningful.

/** Codecs whose bitstream has no alpha plane at all. */
const OPAQUE_VIDEO_CODEC_IDS = new Set([
  'avc1', 'avc3', // H.264
  'apco', 'apcs', 'apcn', 'apch', // ProRes 422 Proxy/LT/Standard/HQ
  'hap1', 'hapy', // HAP, HAP Q
  'mp4v', // MPEG-4 Part 2
  'av01', // AV1 (no alpha in ISOBMFF)
]);

/** Codecs for which the probe really reads alpha side data. */
const PROBED_ALPHA_CODEC_IDS = new Set(['vp08', 'vp09', 'vp8', 'vp9', 'v_vp8', 'v_vp9']);

/**
 * `true` when the video can be transparent, `false` only when it provably cannot,
 * `undefined` when unknown (callers must then treat it as possibly transparent).
 */
export function resolveVideoCanBeTransparent(
  codecId: string | undefined,
  probed: boolean | undefined,
): boolean | undefined {
  if (probed === true) return true;
  const id = codecId?.trim().toLowerCase();
  if (!id) return undefined;
  if (OPAQUE_VIDEO_CODEC_IDS.has(id)) return false;
  if (PROBED_ALPHA_CODEC_IDS.has(id)) return probed;
  return undefined;
}
