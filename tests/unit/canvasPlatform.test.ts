import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isNativeLinuxPreviewPresentActive,
  isNativeLinuxPreviewPresentRequested,
  NATIVE_LINUX_PREVIEW_PRESENT_KEY,
  prefersSoftwarePreviewPresentation,
  prefersSoftwareTimelineCanvas,
  resetCanvasPlatformPreferenceForTests,
  setNativeLinuxPreviewPresentRequested,
} from '../../src/utils/canvasPlatform';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem(NATIVE_LINUX_PREVIEW_PRESENT_KEY);
  resetCanvasPlatformPreferenceForTests();
});
describe('canvas platform policy', () => {
  it.each([
    ['Linux x86_64', 'Mozilla/5.0 (X11; Linux x86_64)', undefined, true],
    ['Linux aarch64', 'Mozilla/5.0 (Linux; Android 15)', undefined, false],
    ['Win32', 'Mozilla/5.0 (Windows NT 10.0)', undefined, false],
    ['MacIntel', 'Mozilla/5.0 (Macintosh)', undefined, false],
    ['', '', { platform: 'Linux' }, true],
  ])('chooses safe presentation for %s', (platform, userAgent, userAgentData, expected) => {
    vi.stubGlobal('navigator', { platform, userAgent, userAgentData });
    expect(prefersSoftwareTimelineCanvas()).toBe(expected);
  });
  it('does not assume a browser platform in non-browser execution', () => {
    vi.stubGlobal('navigator', undefined);
    expect(prefersSoftwareTimelineCanvas()).toBe(false);
  });
});

describe('native preview presentation opt-in on Linux', () => {
  it('keeps software presentation by default and switches with the stored flag at the next page load', () => {
    vi.stubGlobal('navigator', { platform: 'Linux x86_64', userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' });
    expect(prefersSoftwarePreviewPresentation()).toBe(true);

    setNativeLinuxPreviewPresentRequested(true);
    expect(isNativeLinuxPreviewPresentRequested()).toBe(true);
    // Canvases already have their context: this page keeps its choice.
    expect(isNativeLinuxPreviewPresentActive()).toBe(false);
    expect(prefersSoftwarePreviewPresentation()).toBe(true);

    resetCanvasPlatformPreferenceForTests(); // next page load
    expect(prefersSoftwarePreviewPresentation()).toBe(false);
    expect(prefersSoftwareTimelineCanvas()).toBe(true);

    setNativeLinuxPreviewPresentRequested(false);
    resetCanvasPlatformPreferenceForTests();
    expect(prefersSoftwarePreviewPresentation()).toBe(true);
  });

  it('never applies off Linux', () => {
    vi.stubGlobal('navigator', { platform: 'Win32', userAgent: 'Mozilla/5.0 (Windows NT 10.0)' });
    expect(prefersSoftwarePreviewPresentation()).toBe(false);
  });
});
