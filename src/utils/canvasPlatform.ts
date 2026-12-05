/** Linux/Mesa canvas presentation can silently fail despite valid GPU rendering. */
export function prefersSoftwareTimelineCanvas(): boolean {
  if (typeof navigator === 'undefined') return false;
  const info = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = info.userAgentData?.platform || navigator.platform || navigator.userAgent || '';
  return /linux/i.test(platform) && !/android/i.test(`${platform} ${navigator.userAgent || ''}`);
}

/**
 * localStorage flag: '1' presents preview and output canvases natively through WebGPU on Linux
 * too (experimental opt-in, Settings > Performance). Software presentation stays the default
 * because Mesa can leave a WebGPU canvas blank or transparent while every call reports success.
 */
export const NATIVE_LINUX_PREVIEW_PRESENT_KEY = 'ms.preview.nativeLinuxPresent';

// Read once per page: a canvas that handed out a 2D context never hands out a WebGPU one, so
// the choice must not change for canvases configured again later (device-loss recovery).
let nativeLinuxPreviewPresent: boolean | null = null;

function readNativeLinuxPreviewPresentFlag(): boolean {
  try {
    return globalThis.localStorage?.getItem(NATIVE_LINUX_PREVIEW_PRESENT_KEY) === '1';
  } catch {
    return false;
  }
}

/** True when this page presents previews natively on Linux (the opt-in was set before it loaded). */
export function isNativeLinuxPreviewPresentActive(): boolean {
  nativeLinuxPreviewPresent ??= readNativeLinuxPreviewPresentFlag();
  return nativeLinuxPreviewPresent;
}

/** The stored opt-in; it takes effect with the next page load. */
export function isNativeLinuxPreviewPresentRequested(): boolean {
  return readNativeLinuxPreviewPresentFlag();
}

export function setNativeLinuxPreviewPresentRequested(enabled: boolean): void {
  try {
    if (enabled) globalThis.localStorage?.setItem(NATIVE_LINUX_PREVIEW_PRESENT_KEY, '1');
    else globalThis.localStorage?.removeItem(NATIVE_LINUX_PREVIEW_PRESENT_KEY);
  } catch {
    // Storage unavailable (private mode quota): the default stays in effect.
  }
}

/**
 * Preview and output canvases: GPU rendering with main-thread software presentation on Linux,
 * unless the native opt-in is active. Timeline and scope canvases always use prefersSoftwareTimelineCanvas.
 */
export function prefersSoftwarePreviewPresentation(): boolean {
  return prefersSoftwareTimelineCanvas() && !isNativeLinuxPreviewPresentActive();
}

export function resetCanvasPlatformPreferenceForTests(): void {
  nativeLinuxPreviewPresent = null;
}
