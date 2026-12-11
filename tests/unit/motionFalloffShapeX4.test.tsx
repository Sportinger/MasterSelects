import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MotionShapeTab } from '../../src/components/panels/properties/MotionShapeTab';
import { handleEditMotionModifier } from '../../src/services/aiTools/handlers/motionDesign';
import { useTimelineStore } from '../../src/stores/timeline';

/**
 * X4: a falloff on a polygon, star or path shape has no distance to measure, so the planner failed and
 * every replicator copy vanished while the tool reported success and the inspector stayed quiet.
 */
const initialState = useTimelineStore.getState();

describe('Motion Modifier falloff shapes (X4)', () => {
  let clipId: string;
  let ellipseId: string;
  let polygonId: string;

  beforeEach(() => {
    localStorage.removeItem('masterselects.motionModifiersSection.expanded');
    useTimelineStore.setState({
      ...initialState, clips: [], clipKeyframes: new Map(),
      tracks: [{ id: 'video-1', name: 'Video 1', type: 'video', height: 70, muted: false, visible: true, solo: false }],
    });
    const store = useTimelineStore.getState();
    clipId = store.addMotionShapeClip('video-1', 0, { primitive: 'star', duration: 5 })!;
    polygonId = store.addMotionShapeClip('video-1', 6, { primitive: 'polygon', duration: 5 })!;
    ellipseId = store.addMotionShapeClip('video-1', 12, { primitive: 'ellipse', duration: 5 })!;
  });

  afterEach(() => act(() => { useTimelineStore.setState(initialState); }));

  const stackOf = () => useTimelineStore.getState().clips.find((clip) => clip.id === clipId)?.motion?.modifierStack;
  const addNoise = () => handleEditMotionModifier({
    clipId, operation: 'add', kind: 'noise', targetPath: 'replicator.offset.opacity', targetOperation: 'add', targetAmount: 0.5,
  }, useTimelineStore.getState());

  it('the tool refuses a polygon falloff with a reason and keeps the stack', async () => {
    expect((await addNoise()).success).toBe(true);
    const result = await handleEditMotionModifier({ clipId, operation: 'set-falloff', falloffShapeClipId: polygonId }, useTimelineStore.getState());
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/polygon shape.*Rectangle and Ellipse/);
    expect(stackOf()?.falloff).toBeUndefined();

    const ok = await handleEditMotionModifier({ clipId, operation: 'set-falloff', falloffShapeClipId: ellipseId }, useTimelineStore.getState());
    expect(ok.success).toBe(true);
    expect(stackOf()?.falloff?.shapeClipId).toBe(ellipseId);
  });

  it('the inspector offers only Rectangle and Ellipse shapes and names a stored polygon falloff', async () => {
    await addNoise();
    useTimelineStore.getState().updateMotionLayer(clipId, (motion) => ({
      ...motion,
      modifierStack: { ...motion.modifierStack!, falloff: { shapeClipId: polygonId, shapeRevision: 0, feather: 0, invert: false, clip: false } },
    }));
    render(<MotionShapeTab clipId={clipId} />);
    if (!screen.queryByLabelText('Falloff shape')) fireEvent.click(screen.getByRole('button', { name: 'Modifiers' }));

    const select = screen.getByLabelText('Falloff shape') as HTMLSelectElement;
    const enabledOptions = [...select.options].filter((option) => !option.disabled).map((option) => option.value);
    expect(enabledOptions).toEqual([ellipseId]);
    expect(screen.getByTestId('motion-falloff-diagnostic').textContent).toMatch(/polygon shape/);
  });
});
