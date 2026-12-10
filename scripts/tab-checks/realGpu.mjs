/**
 * A check that claims a real graphics card must run on one. Software WebGPU (llvmpipe, lavapipe, SwiftShader) fails
 * silently here: frames are dropped and the preview keeps an old picture, which looks like a product bug. On a Linux
 * host whose kernel was updated without its NVIDIA modules, Chrome falls back to llvmpipe without a word.
 * Returns the adapter's description; throws when there is no hardware adapter.
 */
export async function requireRealGpu(page) {
  const adapter = await page.evaluate(async () => {
    const found = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
    if (!found) return null;
    const info = found.info ?? (await found.requestAdapterInfo?.()) ?? {};
    return { vendor: info.vendor ?? '', architecture: info.architecture ?? '', device: info.device ?? '', description: info.description ?? '',
      fallback: Boolean(found.isFallbackAdapter ?? info.isFallbackAdapter) };
  });
  const text = adapter ? [adapter.vendor, adapter.architecture, adapter.device, adapter.description].filter(Boolean).join(' / ') : 'none';
  if (!adapter || adapter.fallback || /llvmpipe|lavapipe|softpipe|swiftshader|software|cpu/i.test(text) || (/^google/i.test(adapter.vendor) && !adapter.architecture))
    throw new Error(`--gpu needs a real graphics card, but WebGPU runs on: ${text}${adapter?.fallback ? ' (fallback adapter)' : ''}. Check the driver (nvidia-smi) first.`);
  return text;
}
