// What to tell someone whose browser has no WebGPU at all ('gpu' in navigator is false). Reloading or a graphics
// driver does not help then; only another browser or a newer system does. Which one depends on the browser:
// - Safari offers WebGPU from macOS 26, iOS 26 and iPadOS 26 on (older systems lack navigator.gpu, WebKit bug 299237).
// - On iPhone and iPad every browser is WebKit, so "use Chrome" would not help there; only the system update does.
// - A browser inside an app (Instagram, Telegram …) has its own limits: the normal browser is the way out.
// - Chrome and Edge without the interface are old or have WebGPU turned off; on Linux the setup help applies.
// - Everyone else (Firefox, older browsers): a current Chrome or Edge.

import { isMobileAppleWebKit } from './mobileAppleWebKit';
import { msg } from '../i18n';

export type MissingWebGpuCase = 'in-app' | 'apple-mobile' | 'safari-mac' | 'chromium' | 'other';

export interface BrowserEnvironment {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
}

const environmentNow = (): BrowserEnvironment => (typeof navigator === 'undefined' ? {} : navigator);

/** True when the browser offers the WebGPU interface at all (whether a GPU then works is another question). */
export function hasWebGpuInterface(target: object | undefined = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  return !!target && 'gpu' in target;
}

/** Browsers inside apps: Instagram, Facebook, Telegram, WhatsApp, LinkedIn, TikTok, Snapchat, LINE, Android web views. */
export function isInAppBrowser(userAgent = environmentNow().userAgent ?? ''): boolean {
  return /Telegram|Instagram|FBAN|FBAV|FB_IAB|WhatsApp|LinkedInApp|TikTok|musical_ly|Snapchat|\bLine\/|; wv\)/i.test(userAgent)
    // iOS apps show pages in a web view whose user agent lacks Safari's own token.
    || (/iPhone|iPad|iPod/.test(userAgent) && !/Safari\//.test(userAgent));
}

export function missingWebGpuCase(environment: BrowserEnvironment = environmentNow()): MissingWebGpuCase {
  const userAgent = environment.userAgent ?? '';
  if (isInAppBrowser(userAgent)) return 'in-app';
  // iPadOS asks for desktop pages and then names itself a Mac; the touch points tell it apart.
  if (isMobileAppleWebKit(environment)) return 'apple-mobile';
  if (/\b(?:Chrome|Chromium|Edg)\//.test(userAgent)) return 'chromium';
  if (/Macintosh|Mac OS X/.test(userAgent) && /Safari\//.test(userAgent) && !/Firefox|OPR\//.test(userAgent)) return 'safari-mac';
  return 'other';
}

/**
 * Plain words for the missing interface, with the one step that helps. English, because the engine also puts it in
 * its errors; each sentence is marked, so the notice shows it with `t(describeMissingWebGpu())`.
 */
export function describeMissingWebGpu(kind: MissingWebGpuCase = missingWebGpuCase()): string {
  switch (kind) {
    case 'in-app':
      return msg('The preview and export need WebGPU, which this in-app browser does not offer. Open this page in your normal browser.');
    case 'apple-mobile':
      return msg('The preview and export need WebGPU. On iPhone and iPad it comes with iOS and iPadOS 26. Update the system, then open this page again.');
    case 'safari-mac':
      return msg('The preview and export need WebGPU. Safari offers it from macOS 26 on. On an older macOS, open this page in a current Chrome or Edge.');
    case 'chromium':
      return msg('The preview and export need WebGPU, which this browser does not offer. Update it to the current version, or open this page in a current Chrome or Edge.');
    default:
      return msg('The preview and export need WebGPU, which this browser does not offer. Open this page in a current Chrome or Edge.');
  }
}

/** Opening the page elsewhere helps everywhere except on iPhone and iPad, where only the system update does. */
export function canOpenElsewhere(kind: MissingWebGpuCase = missingWebGpuCase()): boolean {
  return kind !== 'apple-mobile';
}
