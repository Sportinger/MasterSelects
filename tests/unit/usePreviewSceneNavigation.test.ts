import { describe, expect, it } from 'vitest';

import {
  resolveSceneNavigationKeyboardDelta,
  shouldClaimHoveredSceneNavKey,
} from '../../src/components/preview/usePreviewSceneNavigation';

const basis = {
  right: { x: 1, y: 0, z: 0 },
  cameraUp: { x: 0, y: 1, z: 0 },
  forward: { x: 0, y: 0, z: -1 },
  distance: 5,
};

function magnitude(vector: { x: number; y: number; z: number }): number {
  return Math.hypot(vector.x, vector.y, vector.z);
}

describe('preview camera keyboard navigation', () => {
  it('moves laterally at the same speed as forward', () => {
    const strafe = resolveSceneNavigationKeyboardDelta(
      basis,
      { right: 1, up: 0, forward: 0 },
      1 / 60,
      1,
    );
    const forward = resolveSceneNavigationKeyboardDelta(
      basis,
      { right: 0, up: 0, forward: 1 },
      1 / 60,
      1,
    );

    expect(magnitude(strafe)).toBeCloseTo(magnitude(forward), 8);
  });

  it('normalizes diagonal movement to avoid a speed jump', () => {
    const straight = resolveSceneNavigationKeyboardDelta(
      basis,
      { right: 1, up: 0, forward: 0 },
      1 / 60,
      1,
    );
    const diagonal = resolveSceneNavigationKeyboardDelta(
      basis,
      { right: 1, up: 0, forward: 1 },
      1 / 60,
      1,
    );

    expect(magnitude(diagonal)).toBeCloseTo(magnitude(straight), 8);
  });
});

describe('preview camera keys while hovering', () => {
  function setup() {
    document.body.innerHTML = `
      <div id="preview" tabindex="0"><button id="inside">x</button></div>
      <div id="timeline" tabindex="0"></div>
      <input id="name" type="text" />
      <div role="dialog"><button id="dialog-button">ok</button></div>`;
    return {
      preview: document.getElementById('preview')!,
      timeline: document.getElementById('timeline')!,
      input: document.getElementById('name')!,
      inside: document.getElementById('inside')!,
      dialogButton: document.getElementById('dialog-button')!,
    };
  }
  const key = (code: string, target: EventTarget, extra: Partial<KeyboardEvent> = {}) => ({
    code, altKey: false, ctrlKey: false, metaKey: false, target, ...extra,
  });

  it('takes move keys over the preview while focus stays in another panel', () => {
    const { preview, timeline } = setup();
    expect(shouldClaimHoveredSceneNavKey(key('KeyW', timeline), preview, true, timeline)).toBe(true);
    expect(shouldClaimHoveredSceneNavKey(key('KeyE', document.body), preview, true, document.body)).toBe(true);
  });

  it('leaves keys alone off the preview, for other keys, modifiers, text entry and dialogs', () => {
    const { preview, timeline, input, inside, dialogButton } = setup();
    expect(shouldClaimHoveredSceneNavKey(key('KeyW', timeline), preview, false, timeline)).toBe(false);
    expect(shouldClaimHoveredSceneNavKey(key('KeyR', timeline), preview, true, timeline)).toBe(false);
    expect(shouldClaimHoveredSceneNavKey(key('KeyS', timeline, { ctrlKey: true }), preview, true, timeline)).toBe(false);
    expect(shouldClaimHoveredSceneNavKey(key('KeyW', input), preview, true, input)).toBe(false);
    expect(shouldClaimHoveredSceneNavKey(key('KeyW', dialogButton), preview, true, dialogButton)).toBe(false);
    // Focus inside the preview: its own key handlers take the key.
    expect(shouldClaimHoveredSceneNavKey(key('KeyW', inside), preview, true, inside)).toBe(false);
    expect(shouldClaimHoveredSceneNavKey(key('KeyW', preview), preview, true, preview)).toBe(false);
  });
});
