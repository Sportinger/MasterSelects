import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/App', () => ({ default: () => null }));
vi.mock('../../src/components/mobileSkin/PhoneApp', () => ({ default: () => null }));

/** How often the editor boot module was loaded; its import is the boot. */
const boot = { loads: 0 };

let frameCallbacks: FrameRequestCallback[] = [];
let visibility: DocumentVisibilityState = 'visible';

/** Lets the entry module and the boot import settle. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

function setVisibility(state: DocumentVisibilityState): void {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
}

async function preload(entry: 'editor' | 'phone' = 'editor'): Promise<void> {
  const loader = await import('../../src/editorEntryLoader');
  await (entry === 'editor' ? loader.preloadEditorRuntime() : loader.preloadPhoneRuntime());
  await settle();
}

describe('editor boot scheduling', () => {
  beforeEach(() => {
    vi.resetModules();
    boot.loads = 0;
    // Registered per test: a hoisted vi.mock factory runs only once for the whole file.
    vi.doMock('../../src/editorBoot', () => {
      boot.loads += 1;
      return {};
    });
    frameCallbacks = [];
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frameCallbacks.push(callback));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.doUnmock('../../src/editorBoot');
  });

  it('waits for the first painted frame in a visible tab', async () => {
    await preload();
    expect(boot.loads).toBe(0);
    expect(frameCallbacks).toHaveLength(1);

    frameCallbacks[0](0);
    await settle();
    expect(boot.loads).toBe(1);
  });

  it('boots at once in a tab that was loaded hidden, where no frame ever comes', async () => {
    visibility = 'hidden';
    await preload();
    expect(frameCallbacks).toHaveLength(0);
    expect(boot.loads).toBe(1);
  });

  it('boots when the tab is hidden before its first frame, and only once', async () => {
    await preload();
    expect(boot.loads).toBe(0);

    setVisibility('hidden');
    await settle();
    expect(boot.loads).toBe(1);

    // The frame arrives when the tab is shown again, and the tab is hidden once more.
    setVisibility('visible');
    frameCallbacks[0](0);
    setVisibility('hidden');
    await settle();
    expect(boot.loads).toBe(1);
  });

  it('stops listening for visibility changes once the frame started the boot', async () => {
    const removed = vi.spyOn(document, 'removeEventListener');
    await preload();
    frameCallbacks[0](0);
    await settle();
    expect(removed).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
  });

  it('schedules one boot for both entry shells', async () => {
    await preload('phone');
    await preload('editor');
    expect(frameCallbacks).toHaveLength(1);
  });
});
