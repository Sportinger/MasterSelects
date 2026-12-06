import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SlotPreviewSelect } from '../../src/components/panels/slot-grid/SlotPreviewSelect';
import { useMediaStore } from '../../src/stores/mediaStore';
import type { Composition } from '../../src/stores/mediaStore/types';
import { useSlotGridPanelStore } from '../../src/stores/slotGridPanelStore';
import { useTimelineStore } from '../../src/stores/timeline';
import { createMockClip } from '../helpers/mockData';

// The media store is mocked for every suite (tests/setup.ts): this suite serves its own state.
const mediaHook = vi.mocked(useMediaStore);
const defaultMediaHook = mediaHook.getMockImplementation();
const initialTimeline = useTimelineStore.getState();
const initialSlotPanel = useSlotGridPanelStore.getState();

function composition(id: string, overrides: Partial<Composition> = {}): Composition {
  return {
    id, name: id, type: 'composition', parentId: null, createdAt: 0,
    width: 1920, height: 1080, frameRate: 25, duration: 20, backgroundColor: '#000',
    ...overrides,
  };
}

const stageClips = [createMockClip({ id: 'screen-clip', isComposition: true, compositionId: 'screens' })];
let mediaState: Record<string, unknown>;

beforeEach(() => {
  localStorage.clear();
  mediaState = {
    compositions: [composition('stage'), composition('screens', { slotOutput: true }), composition('plain')],
    openCompositionIds: ['stage', 'plain'],
    activeCompositionId: 'stage',
    setActiveComposition: vi.fn(),
  };
  mediaHook.mockImplementation(((selector?: (state: Record<string, unknown>) => unknown) => (
    selector ? selector(mediaState) : mediaState
  )) as never);
  useTimelineStore.setState({ clips: stageClips });
  useSlotGridPanelStore.setState({ slotPreviewSource: null });
});

afterEach(() => {
  cleanup();
  if (defaultMediaHook) mediaHook.mockImplementation(defaultMediaHook);
  useTimelineStore.setState(initialTimeline);
  useSlotGridPanelStore.setState(initialSlotPanel);
  localStorage.clear();
});

const select = () => screen.getByRole('combobox', { name: 'Preview in the slot view' }) as HTMLSelectElement;

describe('SlotPreviewSelect', () => {
  it('shows the open composition when it nests a slot output, else the slot program', () => {
    const { rerender } = render(<SlotPreviewSelect />);
    expect(select().value).toBe('stage');
    expect([...select().options].map((option) => option.text)).toEqual(['Slot program', 'stage', 'plain']);

    useTimelineStore.setState({ clips: [] });
    rerender(<SlotPreviewSelect />);
    expect(select().selectedOptions[0].text).toBe('Slot program');
  });

  it('makes a picked composition the active one and keeps the choice; Slot program goes back to the flat program', () => {
    render(<SlotPreviewSelect />);

    fireEvent.change(select(), { target: { value: 'plain' } });
    expect(mediaState.setActiveComposition).toHaveBeenCalledWith('plain');
    expect(useSlotGridPanelStore.getState().slotPreviewSource).toBe('composition');
    expect(localStorage.getItem('masterselects.slotPreviewSource')).toBe('composition');

    fireEvent.change(select(), { target: { value: '__slot-program__' } });
    expect(useSlotGridPanelStore.getState().slotPreviewSource).toBe('program');
    expect(mediaState.setActiveComposition).toHaveBeenCalledTimes(1);
    expect(select().selectedOptions[0].text).toBe('Slot program');
  });
});
