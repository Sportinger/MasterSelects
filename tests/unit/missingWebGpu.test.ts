import { describe, expect, it } from 'vitest';
import { describeGPUInitializationFailure } from '../../src/engine/core/gpuInitializationFailure';
import { canOpenElsewhere, describeMissingWebGpu, hasWebGpuInterface, missingWebGpuCase } from '../../src/utils/missingWebGpu';

const SAFARI_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15';
const FIREFOX_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0';
const FIREFOX_LINUX = 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0';
const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1';
const INSTAGRAM_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 390.0.0';
const TIKTOK_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0 Mobile Safari/537.36 musical_ly_2024';
const OLD_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/110.0.0.0 Safari/537.36';

describe('what to say when the browser has no WebGPU interface', () => {
  it('sends Safari on an older Mac to macOS 26 or a current Chrome or Edge', () => {
    expect(missingWebGpuCase({ userAgent: SAFARI_MAC, platform: 'MacIntel', maxTouchPoints: 0 })).toBe('safari-mac');
    const text = describeMissingWebGpu('safari-mac');
    expect(text).toContain('macOS 26');
    expect(text).toContain('Chrome or Edge');
    expect(canOpenElsewhere('safari-mac')).toBe(true);
  });

  it('sends Firefox and other browsers to a current Chrome or Edge', () => {
    for (const userAgent of [FIREFOX_MAC, FIREFOX_LINUX]) expect(missingWebGpuCase({ userAgent, maxTouchPoints: 0 })).toBe('other');
    expect(describeMissingWebGpu('other')).toMatch(/current Chrome or Edge\.$/);
    expect(missingWebGpuCase({ userAgent: OLD_CHROME })).toBe('chromium');
    expect(describeMissingWebGpu('chromium')).toContain('Update it');
  });

  it('asks iPhone and iPad for iOS 26 instead of another browser, since every browser there is WebKit', () => {
    expect(missingWebGpuCase({ userAgent: IPHONE_SAFARI, platform: 'iPhone' })).toBe('apple-mobile');
    expect(missingWebGpuCase({ userAgent: IPHONE_CHROME, platform: 'iPhone' })).toBe('apple-mobile');
    // iPadOS asks for desktop pages and names itself a Mac; the touch points tell it apart.
    expect(missingWebGpuCase({ userAgent: SAFARI_MAC, platform: 'MacIntel', maxTouchPoints: 5 })).toBe('apple-mobile');
    const text = describeMissingWebGpu('apple-mobile');
    expect(text).toContain('iOS and iPadOS 26');
    expect(text).not.toMatch(/Chrome|Edge/);
    expect(canOpenElsewhere('apple-mobile')).toBe(false);
  });

  it('sends browsers inside apps to the normal browser', () => {
    expect(missingWebGpuCase({ userAgent: INSTAGRAM_IPHONE, platform: 'iPhone' })).toBe('in-app');
    expect(missingWebGpuCase({ userAgent: TIKTOK_ANDROID })).toBe('in-app');
    expect(describeMissingWebGpu('in-app')).toContain('normal browser');
  });

  it('tells the missing interface apart from a browser whose GPU does not work', () => {
    expect(hasWebGpuInterface({})).toBe(false);
    expect(hasWebGpuInterface({ gpu: {} })).toBe(true);
    // Interface there, adapter missing: the existing hardware advice stays.
    expect(describeGPUInitializationFailure('adapter_unavailable')).toContain('graphics driver');
    expect(describeGPUInitializationFailure('unsupported')).not.toMatch(/driver|hardware acceleration|reload/i);
  });
});
