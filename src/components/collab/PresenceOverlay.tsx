import { useEffect, useRef } from 'react';
import { usePresenceStore, type PresencePerson } from '../../stores/presenceStore';
import { useMediaStore } from '../../stores/mediaStore';
import { useTimelineStore } from '../../stores/timeline';

const FRAME_MS = 50;
interface Mark {
  key: string;
  kind: 'frame' | 'drag' | 'playhead' | 'pointer' | 'edge';
  left: number;
  top: number;
  width?: number;
  height?: number;
  person: PresencePerson;
  label?: string;
}

/** Part of `box` inside `clip`, or null when nothing of it shows. */
function visible(
  box: { left: number; top: number; right: number; bottom: number },
  clip: DOMRect,
): (Pick<Mark, 'left' | 'top'> & { width: number; height: number }) | null {
  const left = Math.max(box.left, clip.left),
    top = Math.max(box.top, clip.top),
    right = Math.min(box.right, clip.right),
    bottom = Math.min(box.bottom, clip.bottom);
  return right - left > 1 && bottom - top > 1 ? { left, top, width: right - left, height: bottom - top } : null;
}

/** Marks of one person in one open panel. Positions come from the panels themselves, so each layout shows them in its own place. */
function marksIn(panel: HTMLElement, person: PresencePerson): Mark[] {
  const { state } = person,
    type = panel.dataset.panelType,
    bounds = panel.getBoundingClientRect(),
    marks: Mark[] = [];
  if (!bounds.width || !bounds.height) return marks;
  // Timeline and preview show one composition: a pointer in another one (also a variant) would point at the wrong thing.
  const elsewhere =
    (type === 'timeline' || type === 'preview') && state.compositionId !== useMediaStore.getState().activeCompositionId;
  const { pointer } = state;
  if (pointer && pointer.panel === type && !elsewhere)
    marks.push({
      key: 'pointer',
      kind: 'pointer',
      left: bounds.left + pointer.x * bounds.width,
      top: bounds.top + pointer.y * bounds.height,
      person,
      label: person.name,
    });
  const frame = (key: string, box: DOMRect | Mark, label?: string, kind: Mark['kind'] = 'frame') => {
    const shown = visible(
      { left: box.left, top: box.top, right: box.left + (box.width ?? 0), bottom: box.top + (box.height ?? 0) },
      bounds,
    );
    if (shown) marks.push({ key, kind, ...shown, person, label });
  };
  if (type === 'timeline') {
    if (elsewhere) return marks;
    const { clips, zoom, scrollX } = useTimelineStore.getState(),
      lanes = new Map(
        [...panel.querySelectorAll<HTMLElement>('.track-lane[data-track-id]')].map(lane => [
          lane.dataset.trackId!,
          lane,
        ]),
      );
    const area = [...lanes.values()][0]?.getBoundingClientRect();
    if (!area) return marks;
    const place = (key: string, track: string, start: number, duration: number, kind: Mark['kind']): -1 | 0 | 1 => {
      const x = area.left + start * zoom - scrollX,
        lane = lanes.get(track)?.getBoundingClientRect();
      if (x + duration * zoom < area.left) return -1;
      if (x > area.right) return 1;
      const shown =
        lane &&
        visible(
          { left: x, right: x + duration * zoom, top: lane.top, bottom: lane.bottom },
          new DOMRect(area.left, bounds.top, area.width, bounds.height),
        );
      if (shown) marks.push({ key, kind, ...shown, person, label: kind === 'drag' ? undefined : person.name });
      return 0;
    };
    let outside: -1 | 0 | 1 = 0,
      inside = false;
    const dragged = new Set(state.drag.map(item => item.clip));
    for (const clip of clips)
      if (state.clips.includes(clip.id) && !dragged.has(clip.id)) {
        const side = place(`clip-${clip.id}`, clip.trackId, clip.startTime, clip.duration, 'frame');
        if (side) outside = side;
        else inside = true;
      }
    for (const item of state.drag) {
      const side = place(`drag-${item.clip}`, item.track, item.start, item.duration, 'drag');
      if (side) outside = side;
      else inside = true;
    }
    const playhead = area.left + state.playhead * zoom - scrollX;
    if (playhead >= area.left && playhead <= area.right) {
      marks.push({ key: 'playhead', kind: 'playhead', left: playhead, top: bounds.top, height: bounds.height, person });
      if (!state.clips.length) inside = true;
    } else if (!state.clips.length) outside = playhead < area.left ? -1 : 1;
    if (!inside && outside)
      marks.push({
        key: 'edge',
        kind: 'edge',
        left: outside < 0 ? area.left + 4 : area.right - 4,
        top: area.top + 4,
        width: outside,
        person,
        label: outside < 0 ? `‹ ${person.name}` : `${person.name} ›`,
      });
    return marks;
  }
  const find = (attribute: string, ids: readonly string[]) => {
    for (const id of ids) {
      const element = panel.querySelector(`[${attribute}="${CSS.escape(id)}"]`);
      if (element) {
        const target = element.getBoundingClientRect().height ? element : element.firstElementChild;
        if (target) frame(`${attribute}-${id}`, target.getBoundingClientRect(), person.name);
      }
    }
  };
  find('data-item-id', state.media);
  if (state.object?.kind === 'node') find('data-node-id', [state.object.id]);
  if (state.object?.kind === 'composition') find('data-comp-id', [state.object.id]);
  // The same clip is open in both inspectors: mark the control in use.
  if (
    state.field &&
    state.panel === type &&
    state.object?.kind === 'clip' &&
    state.object.id === useTimelineStore.getState().primarySelectedClipId
  ) {
    const control = panel.querySelector(`[aria-label="${CSS.escape(state.field)}"]`),
      // The person's caret in the field already carries the name.
      caretShown = control?.parentElement?.querySelector(`.shared-text-caret[data-person="${CSS.escape(person.id)}"]`);
    if (control) frame('field', control.getBoundingClientRect(), caretShown ? undefined : person.name);
  }
  return marks;
}

/** Draws where the others are, in every open panel that shows what they work on. */
export function PresenceOverlay() {
  const root = useRef<HTMLDivElement>(null),
    shown = usePresenceStore(state => state.people.length > 0 && !state.quiet);
  useEffect(() => {
    if (!shown) return;
    const elements = new Map<string, HTMLElement>();
    let frame = 0,
      drawn = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - drawn < FRAME_MS || !root.current) return;
      drawn = now;
      const panels = [...document.querySelectorAll<HTMLElement>('[data-panel-type]')],
        used = new Set<string>();
      const marks = usePresenceStore
        .getState()
        .people.flatMap(person =>
          panels.flatMap((panel, index) =>
            marksIn(panel, person).map(mark => ({ ...mark, key: `${person.id}:${index}:${mark.key}` })),
          ),
        );
      for (const mark of marks) {
        used.add(mark.key);
        let element = elements.get(mark.key);
        if (!element) {
          element = document.createElement(mark.kind === 'edge' ? 'button' : 'div');
          element.className = `presence-mark presence-${mark.kind}`;
          if (mark.kind === 'edge') {
            element.tabIndex = -1;
            element.onclick = () => {
              void import('../../services/collab/presence').then(({ goTo }) => goTo(mark.person.id));
            };
          }
          elements.set(mark.key, element);
          root.current.append(element);
        }
        const { style } = element,
          label = mark.label ?? '';
        style.setProperty('--person', mark.person.color);
        style.transform = `translate(${mark.left}px, ${mark.top}px)${mark.kind === 'edge' && mark.width === 1 ? ' translateX(-100%)' : ''}`;
        if (mark.kind !== 'edge' && mark.width) style.width = `${mark.width}px`;
        if (mark.height) style.height = `${mark.height}px`;
        if (element.dataset.label !== label) {
          element.dataset.label = label;
          if (mark.kind === 'edge') element.textContent = label;
        }
      }
      for (const [key, element] of elements)
        if (!used.has(key)) {
          element.remove();
          elements.delete(key);
        }
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      for (const element of elements.values()) element.remove();
    };
  }, [shown]);
  return <div className="presence-overlay" ref={root} />;
}
