import type { NativeSceneRenderer } from './NativeSceneRenderer';

// Nested frames are synchronous. If the main viewport has initialized 3D already,
// use its renderer immediately, including when rendering a frame for export.
let current: NativeSceneRenderer | undefined = import.meta.hot?.data?.renderer;
let pending: Promise<boolean> | undefined;

export function rememberNativeSceneRenderer(renderer: NativeSceneRenderer) {
  current = renderer;
}

export function peekNativeSceneRenderer() {
  return current;
}

export function initializeNestedScene(width: number, height: number) {
  pending ??= import('./NativeSceneRenderer')
    .then(({ getNativeSceneRenderer }) => getNativeSceneRenderer().initialize(width, height))
    .finally(() => { pending = undefined; });
  return pending;
}

if (import.meta.hot) {
  import.meta.hot.dispose(data => { data.renderer = current; });
}
