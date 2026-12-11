import { describe, expect, it } from 'vitest';

import { isMotionPathTextEntryActive, resolveMotionPathEligibility } from '../../src/components/preview/motionPathGeometry';
import { resolvePreviewOverlayFlags, resolvePreviewOverlayMode } from '../../src/services/previewOverlayCatalog';
import { createMockClip } from '../helpers/mockData';

/**
 * X27: a selected text clip in Edit mode counted as "text mode", so its motion path never showed. Only
 * typing into the text blocks the path; moving a text clip works like any 2D clip.
 */
describe('motion path on text clips (X27)', () => {
  const textClip = createMockClip({ id: 'clip-text', textProperties: { text: 'Hello' } as never });
  const eligibility = (textModeActive: boolean) => resolveMotionPathEligibility({
    enabled: true, clip: textClip, editableSource: true, sourceMonitorActive: false,
    playbackActive: false, maskModeActive: false, textModeActive, hasProjection: true,
  });

  it('shows the path of a selected text clip that is not being typed into', () => {
    const textModeActive = isMotionPathTextEntryActive({ textTypingActive: false, textPreviewEditorEnabled: false });
    expect(textModeActive).toBe(false);
    expect(eligibility(textModeActive)).toEqual({ eligible: true, reason: null });
  });

  it('still hides the path while the text is typed', () => {
    expect(isMotionPathTextEntryActive({ textTypingActive: true, textPreviewEditorEnabled: false })).toBe(true);
    expect(isMotionPathTextEntryActive({ textTypingActive: false, textPreviewEditorEnabled: true })).toBe(true);
    expect(eligibility(true)).toEqual({ eligible: false, reason: 'text-mode' });
  });

  it('draws the path, its handles and neighbors in the Text overlay mode by default', () => {
    const mode = resolvePreviewOverlayMode({
      editCameraModeActive: false, editMode: true, isPlaying: false, maskPanelActive: false,
      playbackInEdit: false, sceneNavEnabled: false, textClipEditMode: true,
    });
    expect(mode).toBe('text');
    const flags = resolvePreviewOverlayFlags(mode, {});
    expect([flags.motionPath, flags.motionPathHandles, flags.motionPathGhosts]).toEqual([true, true, true]);
  });
});
