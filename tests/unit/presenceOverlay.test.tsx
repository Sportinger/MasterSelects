import { render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PresenceOverlay } from '../../src/components/collab/PresenceOverlay';
import { usePresenceStore, type PresencePerson } from '../../src/stores/presenceStore';

vi.mock('../../src/stores/mediaStore', () => ({ useMediaStore: { getState: () => ({ activeCompositionId: 'variant' }) } }));
vi.mock('../../src/stores/timeline', () => ({ useTimelineStore: { getState: () => ({ clips: [], zoom: 1, scrollX: 0, primarySelectedClipId: null }) } }));

const person = (id: string, panel: string, compositionId: string) => ({ id, memberId: id, name: id, color: '#f00',
  state: { id, panel: null, object: null, field: null, compositionId, playhead: 0, playing: false, clips: [], media: [], drag: [], pointer: { panel, x: 0.5, y: 0.5 } } }) as unknown as PresencePerson;

afterEach(() => { vi.restoreAllMocks(); usePresenceStore.setState({ people: [] }); });

it('shows a pointer in the timeline and preview only to people in the same composition', async () => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, x: 0, y: 0, toJSON: () => ({}) });
  usePresenceStore.setState({ people: [
    person('timeline-other', 'timeline', 'original'), person('preview-other', 'preview', 'original'),
    person('timeline-same', 'timeline', 'variant'), person('preview-same', 'preview', 'variant'), person('media-other', 'media', 'original'),
  ] });
  const { container } = render(<><div data-panel-type="timeline" /><div data-panel-type="preview" /><div data-panel-type="media" /><PresenceOverlay /></>);
  const labels = () => [...container.querySelectorAll<HTMLElement>('.presence-pointer')].map(mark => mark.dataset.label).toSorted();
  await waitFor(() => expect(labels().length).toBeGreaterThan(0));
  expect(labels()).toEqual(['media-other', 'preview-same', 'timeline-same']);
});
