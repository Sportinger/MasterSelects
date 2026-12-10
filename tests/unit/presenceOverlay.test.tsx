import { render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PresenceOverlay } from '../../src/components/collab/PresenceOverlay';
import { usePresenceStore, type PresencePerson } from '../../src/stores/presenceStore';

vi.mock('../../src/stores/mediaStore', () => ({ useMediaStore: { getState: () => ({ activeCompositionId: 'variant' }) } }));
const selection = vi.hoisted(() => ({ clip: null as string | null }));
vi.mock('../../src/stores/timeline', () => ({ useTimelineStore: { getState: () => ({ clips: [], zoom: 1, scrollX: 0, primarySelectedClipId: selection.clip }) } }));

const person = (id: string, panel: string, compositionId: string) => ({ id, memberId: id, name: id, color: '#f00',
  state: { id, panel: null, object: null, field: null, compositionId, playhead: 0, playing: false, clips: [], media: [], drag: [], pointer: { panel, x: 0.5, y: 0.5 } } }) as unknown as PresencePerson;

afterEach(() => { vi.restoreAllMocks(); usePresenceStore.setState({ people: [] }); selection.clip = null; });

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

it('leaves the name off the frame of a text field where the person\u2019s caret already carries it', async () => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, x: 0, y: 0, toJSON: () => ({}) });
  selection.clip = 'c1';
  const inField = (id: string) => {
    const base = person(id, 'none', 'variant');
    return { ...base, state: { ...base.state, pointer: null, panel: 'clip-properties', object: { kind: 'clip', id: 'c1' }, field: 'Text content' } } as unknown as PresencePerson;
  };
  usePresenceStore.setState({ people: [inField('ann'), inField('ben')] });
  const { container } = render(<>
    <div data-panel-type="clip-properties"><div className="shared-text-field"><textarea aria-label="Text content" />
      <div className="shared-text-carets"><div className="shared-text-caret" data-person="ann" /></div></div></div>
    <PresenceOverlay />
  </>);
  const labels = () => [...container.querySelectorAll<HTMLElement>('.presence-frame')].map(mark => mark.dataset.label).toSorted();
  await waitFor(() => expect(labels().length).toBe(2));
  // Ann's caret is drawn in the field and carries her name; Ben's is not (scrolled away), so his frame keeps it.
  expect(labels()).toEqual(['', 'ben']);
});
