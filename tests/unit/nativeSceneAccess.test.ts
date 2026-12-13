import { describe, expect, it } from 'vitest';
import { initializeNestedScene, peekNativeSceneRenderer } from '../../src/engine/native3d/nativeSceneAccess';

describe('lazy nested scene access', () => {
  it('coalesces requests and makes the initialized main renderer available synchronously', async () => {
    expect(peekNativeSceneRenderer()).toBeUndefined();
    const first = initializeNestedScene(640, 360);
    expect(initializeNestedScene(640, 360)).toBe(first);
    await expect(first).resolves.toBe(true);
    const { getNativeSceneRenderer } = await import('../../src/engine/native3d/NativeSceneRenderer');
    expect(peekNativeSceneRenderer()).toBe(getNativeSceneRenderer());
    expect(peekNativeSceneRenderer()?.isInitialized).toBe(true);
  }, 30000);
});
