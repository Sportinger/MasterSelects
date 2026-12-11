// Step targets for docShotSteps.mjs (ui-shot.mjs, doc-clip.mjs): what the editor draws without a DOM
// element per thing, or what is easiest to name by project content – timeline clips, their edges and fade
// handles, track times, the ruler, the playhead, transitions, keyframes, mask points, slots, node cards and
// media items. Importing this module registers them (registerTargets). Every target is resolved in the page
// against the live stores (window.__docShot.stores), so it follows zoom, scroll and layout.
//
//   media:<file name>                 the item in the Media panel
//   track:<track name>@<seconds>      a time on a track (the lane's middle)
//   track-header:<track name>         the track's header
//   ruler:<seconds>                   a time in the time ruler (also ruler@<seconds>)
//   timeline-top:<seconds>            the top edge of the tracks; once a media drag moved up against it, the new-track drop
//                                     zone there ("to": ["track:Video 1@2", "timeline-top@2", "timeline-top@2"]; also timeline-top@)
//   playhead                          the playhead's head in the ruler
//   clip:<name>[:start|end|<0–1>|<s>s]  a clip by its name or its media file's name (default: its middle);
//                                     start/end sit 3 px inside the edge, on the trim handle; `#2` picks
//                                     the second clip of that name (clip:dancer.mp4#2:0.5)
//   fade:<name>:in|out                the clip's fade handle (top corner; hover the clip first)
//   transition:<clip A>[|<clip B>][:start|end|middle]  the transition after clip A: its resize handles or its body
//   keyframe:[<clip name>:]<property>@<seconds>  the diamond of that key (clip time), on the selected
//                                     clip without a name ("keyframe:opacity@1")
//   mask:<n>:<vertex>|:inside|:handle:<vertex>:in|out|:edge:<from>  mask n (1 = first) of the selected
//                                     clip: a point (0-based), inside the outline, a curve handle, an edge
//   slot:<row letter><column>         a Slot Grid cell of the shown deck ("slot:A1")
//   node:<id or title>[:expand]                a card on the Node Workspace canvas (local id, or its exact title)
//   textbox-corner:top-left|top-right|bottom-right|bottom-left, textbox-edge:top|right|bottom|left
//                                     the text box of the text clip being edited in the preview
//   motion-path-point:<n>, motion-path-handle:<n>:in|out   key n (1 = first in time) of the selected clip's
//                                     position path in the preview, and its curve handles
//
// `editorTarget` runs in the page and returns { left, top, right, bottom, x, y } in CSS px, { missing, area }
// when the target is known but not found (area: the box and text of where it should be), or null for a target
// that is not one of these.
import { registerTargets } from './docShotSteps.mjs';

/** Prefixes `editorTarget` answers for (`ruler@3` is read as `ruler:3`). */
export const EDITOR_TARGET_PREFIXES = ['media', 'track', 'track-header', 'ruler', 'timeline-top', 'playhead', 'clip', 'fade', 'transition',
  'keyframe', 'mask', 'slot', 'node', 'textbox-corner', 'textbox-edge', 'motion-path-point', 'motion-path-handle'];

/** Page side, synchronous (a docShotSteps resolver): the full target ("clip:a.mp4:start"). */
export function editorTarget(target) {
  if (typeof target !== 'string') return null;
  target = target.replace(/^(ruler|timeline-top)@/, '$1:');
  const docShot = window.__docShot;
  const box = element => { const r = element.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
  const centre = b => ({ ...b, x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 });
  const visible = element => (docShot?.visible ? docShot.visible(element) : (() => {
    const r = element.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  })());
  const firstVisible = selector => [...document.querySelectorAll(selector)].find(visible);
  const timelineArea = () => document.querySelector('[data-guided-target="timeline-tracks"]') ?? document.querySelector('.timeline-tracks');
  // What the area shows, so a failed step says what was there instead ("the Masks tab shows: No masks").
  const missing = (text, area) => ({ missing: text, area: area ? { ...box(area), text: area.innerText?.replace(/\s+/g, ' ').trim().slice(0, 500) } : undefined });
  const timelineStore = docShot?.stores?.timeline, mediaStore = docShot?.stores?.media;
  if (!timelineStore) return missing('the editor stores are not loaded (window.__docShot.stores.timeline)');
  const timeline = timelineStore.getState();
  const mediaFiles = mediaStore?.getState().files ?? [];
  const fileName = id => mediaFiles.find(file => file.id === id)?.name;
  const isSelected = id => timeline.selectedClipIds?.has?.(id) ?? timeline.selectedClipIds?.includes?.(id) ?? false;

  const trackByName = name => timeline.tracks.find(track => track.name === name);
  const lane = trackId => firstVisible(`.track-lane[data-track-id="${CSS.escape(trackId)}"]`) ?? document.querySelector(`.track-lane[data-track-id="${CSS.escape(trackId)}"]`);
  /** x of a timeline time on the lanes (their scroll container is translated by the scroll position). */
  const laneX = (trackId, time) => {
    const element = lane(trackId);
    return element ? element.getBoundingClientRect().left + time * timeline.zoom : undefined;
  };
  const parseTime = text => { const value = Number(text); if (!Number.isFinite(value)) throw new Error(`"${text}" is not a time in seconds`); return value; };
  const clipsNamed = name => timeline.clips.filter(clip => clip.name === name || fileName(clip.mediaFileId) === name || clip.id === name)
    .toSorted((a, b) => a.startTime - b.startTime);
  const clipByName = spec => {
    const [name, nth = '1'] = spec.split('#');
    return clipsNamed(name)[Number(nth) - 1];
  };
  const clipNames = () => [...new Set(timeline.clips.map(clip => clip.name))].join(', ') || 'none';
  const inView = (point, area) => {
    const b = area?.getBoundingClientRect();
    return !b || (point.x >= b.left && point.x <= b.right && point.y >= b.top && point.y <= b.bottom);
  };

  if (target.startsWith('track:')) {
    const [name, at] = target.slice(6).split('@');
    const track = trackByName(name);
    if (!track) return missing(`no track named "${name}" (tracks: ${timeline.tracks.map(item => item.name).join(', ')})`, timelineArea());
    const element = lane(track.id);
    if (!element) return missing(`track "${name}" has no lane on screen`, timelineArea());
    const r = element.getBoundingClientRect(), point = { x: r.left + parseTime(at ?? '0') * timeline.zoom, y: (r.top + r.bottom) / 2 };
    if (!inView(point, timelineArea())) return missing(`${target} lies outside the visible timeline (zoom or scroll it in the setup)`, timelineArea());
    return { ...point, left: point.x - 4, top: r.top, right: point.x + 4, bottom: r.bottom };
  }
  if (target.startsWith('track-header:')) {
    const name = target.slice(13), track = trackByName(name);
    if (!track) return missing(`no track named "${name}"`, timelineArea());
    const header = firstVisible(`[data-track-reorder-id="${CSS.escape(track.id)}"]`);
    if (!header) return missing(`the header of track "${name}" is not on screen`, timelineArea());
    const name_ = header.querySelector('.track-name');
    return centre(box(name_ && visible(name_) ? name_ : header));
  }
  if (target.startsWith('ruler:')) {
    const ruler = firstVisible('[data-guided-target="timeline-ruler"]') ?? firstVisible('.time-ruler-wrapper');
    if (!ruler) return missing('the time ruler is not on screen', timelineArea());
    const r = ruler.getBoundingClientRect(), x = r.left + parseTime(target.slice(6)) * timeline.zoom - timeline.scrollX;
    if (x < r.left || x > r.right) return missing(`${target} lies outside the visible ruler`, ruler);
    return { x, y: (r.top + r.bottom) / 2, left: x - 4, top: r.top, right: x + 4, bottom: r.bottom };
  }
  if (target.startsWith('timeline-top:')) {
    // Dropping media on a new video track: dragged upward against the top edge of the tracks, the timeline offers
    // a drop zone ("+ Drop to create new Video Track"). Once it shows, this is the time in that zone; before, a
    // point just inside the top edge (the band of the gesture, useExternalDrop).
    const first = timeline.tracks.find(track => track.type === 'video');
    const element = first && lane(first.id);
    if (!element) return missing('no video track on screen', timelineArea());
    const r = element.getBoundingClientRect(), x = r.left + parseTime(target.slice(13)) * timeline.zoom;
    const zone = firstVisible('.new-track-drop-zone.video');
    if (zone) { const z = zone.getBoundingClientRect(); return { x, y: (z.top + z.bottom) / 2, left: x - 4, top: z.top, right: x + 4, bottom: z.bottom }; }
    const top = (document.querySelector('.timeline-lane-reference') ?? element).getBoundingClientRect().top;
    return { x, y: top + 14, left: x - 4, top, right: x + 4, bottom: top + 28 };
  }
  if (target === 'playhead') {
    const head = firstVisible('.playhead .playhead-head') ?? firstVisible('[data-ai-id="timeline-playhead"]');
    return head ? centre(box(head)) : missing('the playhead is not on screen', timelineArea());
  }
  if (target.startsWith('clip:')) {
    const parts = target.slice(5).split(':');
    const where = parts.length > 1 && /^(start|end|[\d.]+s?)$/.test(parts.at(-1)) ? parts.pop() : '0.5';
    const clip = clipByName(parts.join(':'));
    if (!clip) return missing(`no clip "${parts.join(':')}" on the timeline (clips: ${clipNames()})`, timelineArea());
    const element = lane(clip.trackId);
    if (!element) return missing(`the track of clip "${clip.name}" is not on screen`, timelineArea());
    const r = element.getBoundingClientRect(), left = laneX(clip.trackId, clip.startTime), width = clip.duration * timeline.zoom;
    const x = where === 'start' ? left + 3 : where === 'end' ? left + width - 3
      : where.endsWith('s') ? laneX(clip.trackId, clip.startTime + Number(where.slice(0, -1))) : left + width * Number(where);
    const point = { x, y: (r.top + r.bottom) / 2 };
    if (!inView(point, timelineArea())) return missing(`${target} lies outside the visible timeline`, timelineArea());
    // A point in the clip (start, end, a time) is a handle-wide box there, so callouts and marks sit beside it.
    if (where !== '0.5' || target.endsWith(':0.5')) return { ...point, left: x - 4, top: r.top, right: x + 4, bottom: r.bottom };
    return { ...point, left, top: r.top, right: left + width, bottom: r.bottom };
  }
  if (target.startsWith('fade:')) {
    const parts = target.slice(5).split(':'), edge = parts.pop();
    const clip = clipByName(parts.join(':'));
    if (!clip || !['in', 'out'].includes(edge)) return missing(`no clip "${parts.join(':')}" or no edge in|out in ${target}`, timelineArea());
    const handle = firstVisible(`.clip-interaction-shell[data-clip-id="${CSS.escape(clip.id)}"] [data-shell-fade-edge="${edge === 'in' ? 'left' : 'right'}"]`)
      ?? firstVisible(`[data-guided-target="timeline-fade:${CSS.escape(clip.id)}:${edge === 'in' ? 'start' : 'end'}"]`);
    if (handle) return centre(box(handle));
    return missing(`the ${edge} fade handle of "${clip.name}" is not shown: move onto the clip first (it appears on hover)`, timelineArea());
  }
  if (target.startsWith('transition:')) {
    const parts = target.slice(11).split(':');
    const where = ['start', 'end', 'middle'].includes(parts.at(-1)) ? parts.pop() : 'middle';
    const [nameA] = parts.join(':').split('|');
    const clipA = clipByName(nameA);
    if (!clipA?.transitionOut) return missing(`no transition after clip "${nameA}" (clips: ${clipNames()})`, timelineArea());
    const element = lane(clipA.trackId), cut = laneX(clipA.trackId, clipA.startTime + clipA.duration);
    const r = element?.getBoundingClientRect();
    const overlay = [...document.querySelectorAll('.timeline-transition')].filter(visible).map(item => ({ item, b: box(item) }))
      .filter(({ b }) => r && b.top < r.bottom && b.bottom > r.top && b.left - 2 <= cut && b.right + 2 >= cut)[0];
    if (!overlay) return missing(`the transition after "${clipA.name}" is not drawn on screen`, timelineArea());
    if (where === 'middle') return centre(overlay.b);
    const handle = overlay.item.querySelector(`.timeline-transition-resize-handle.${where}`);
    return handle ? centre(box(handle)) : { ...overlay.b, x: where === 'start' ? overlay.b.left + 2 : overlay.b.right - 2, y: (overlay.b.top + overlay.b.bottom) / 2 };
  }
  if (target.startsWith('keyframe:')) {
    const spec = target.slice(9), at = spec.lastIndexOf('@');
    const head = spec.slice(0, at), time = parseTime(spec.slice(at + 1));
    const split = head.lastIndexOf(':');
    const clip = split > 0 ? clipByName(head.slice(0, split)) : timeline.clips.find(item => isSelected(item.id));
    const property = split > 0 ? head.slice(split + 1) : head;
    if (!clip) return missing(`no clip for ${target} (name it or select the clip in the setup)`, timelineArea());
    const keys = timeline.clipKeyframes?.get?.(clip.id) ?? [];
    const key = keys.filter(item => item.property === property).toSorted((a, b) => Math.abs(a.time - time) - Math.abs(b.time - time))[0];
    if (!key || Math.abs(key.time - time) > 0.05) {
      return missing(`no ${property} key at ${time} s on "${clip.name}" (keys: ${keys.map(item => `${item.property}@${item.time.toFixed(2)}`).join(', ') || 'none'})`, timelineArea());
    }
    const diamond = firstVisible(`.keyframe-diamond[data-keyframe-id="${CSS.escape(key.id)}"]`) ?? firstVisible(`[data-keyframe-id="${CSS.escape(key.id)}"]`);
    return diamond ? centre(box(diamond)) : missing(`the ${property} key of "${clip.name}" is not drawn: open the clip's keyframe rows first`, timelineArea());
  }
  if (target.startsWith('mask:')) {
    const [n, kind, ...rest] = target.slice(5).split(':');
    const clip = timeline.clips.find(item => isSelected(item.id));
    const mask = clip?.masks?.[Number(n) - 1];
    const preview = firstVisible('[data-guided-target="preview"]') ?? firstVisible('.preview-canvas-wrapper');
    if (!mask) return missing(`the selected clip has no mask ${n} (masks: ${clip?.masks?.length ?? 0}; select the clip in the setup)`, preview);
    const id = CSS.escape(mask.id);
    // Edges are SVG paths: their box leaves out the stroke, so a straight horizontal or vertical edge is 0 px high
    // or wide. Points come from the path itself (getPointAtLength through its screen matrix).
    const edgePaths = from => [...document.querySelectorAll(`path[data-guided-mask-edge^="${id}:${from}"]`)]
      .filter(path => path.getTotalLength?.() > 0 && path.getScreenCTM());
    const onScreen = (path, at) => {
      const point = path.getPointAtLength(at), matrix = path.getScreenCTM();
      return { x: matrix.a * point.x + matrix.c * point.y + matrix.e, y: matrix.b * point.x + matrix.d * point.y + matrix.f };
    };
    const dot = (point, size = 6) => ({ x: point.x, y: point.y, left: point.x - size, top: point.y - size, right: point.x + size, bottom: point.y + size });
    if (kind === 'inside') {
      // A point well inside the outline that hits no edge, point or handle (those would be dragged instead).
      const paths = edgePaths('');
      if (!paths.length) return missing(`mask ${n} shows no outline (open the Masks tab or select the clip)`, preview);
      const outline = paths.flatMap(path => Array.from({ length: 16 }, (_, index) => onScreen(path, path.getTotalLength() * index / 16)));
      const inside = (x, y) => {
        let hit = false;
        for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
          const a = outline[i], b = outline[j];
          if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) hit = !hit;
        }
        return hit;
      };
      const free = (x, y) => {
        const element = document.elementFromPoint(x, y);
        return !element?.closest('[data-guided-mask-edge], [data-guided-mask-vertex], [data-guided-mask-handle-index], [data-guided-target^="mask-rotation"]');
      };
      const xs = outline.map(p => p.x), ys = outline.map(p => p.y);
      const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
      const centreX = xs.reduce((sum, x) => sum + x, 0) / xs.length, centreY = ys.reduce((sum, y) => sum + y, 0) / ys.length;
      const candidates = [];
      for (let gy = 1; gy < 12; gy += 1) for (let gx = 1; gx < 12; gx += 1) {
        const x = left + (right - left) * gx / 12, y = top + (bottom - top) * gy / 12;
        const edgeDistance = Math.min(...outline.map(p => Math.hypot(p.x - x, p.y - y)));
        candidates.push({ x, y, score: edgeDistance - 0.25 * Math.hypot(x - centreX, y - centreY) });
      }
      const best = candidates.filter(c => inside(c.x, c.y) && free(c.x, c.y)).toSorted((a, b) => b.score - a.score)[0];
      return best ? dot(best) : missing(`mask ${n} has no free point inside its outline (too thin, or covered by points and edges)`, preview);
    }
    if (kind === 'edge') {
      const path = edgePaths(`${rest[0]}:`)[0];
      return path ? dot(onScreen(path, path.getTotalLength() / 2))
        : missing(`${target} is not drawn in the preview (mask edges show while the Masks tab is open and the mask is edited)`, preview);
    }
    const element = kind === 'handle' ? firstVisible(`[data-guided-mask-handle-index="${id}:${rest[0]}:${rest[1]}"]`)
      : firstVisible(`[data-guided-mask-vertex-index="${id}:${kind}"]`);
    return element ? centre(box(element)) : missing(`${target} is not drawn in the preview (mask points show while the Masks tab is open)`, preview);
  }
  if (target.startsWith('slot:')) {
    const match = /^([A-Za-z])(\d+)$/.exec(target.slice(5));
    const grid = firstVisible('.slot-grid-container');
    if (!match) return missing(`${target}: name a slot as <row letter><column>, e.g. slot:A1`, grid);
    if (!grid) return missing('the Slot Grid is not shown (switch the timeline to it in the setup)', timelineArea());
    const cells = [...grid.querySelectorAll('[data-slot-index]')].filter(visible).filter((cell, index, all) => all.findIndex(other => other.dataset.slotIndex === cell.dataset.slotIndex) === index);
    const columns = grid.querySelectorAll('.slot-grid-col-header').length || 1;
    const base = Math.min(...cells.map(cell => Number(cell.dataset.slotIndex)));
    const wanted = base + (match[1].toUpperCase().charCodeAt(0) - 65) * columns + Number(match[2]) - 1;
    const cell = cells.find(item => Number(item.dataset.slotIndex) === wanted);
    return cell ? centre(box(cell)) : missing(`no slot ${match[0]} on screen (${cells.length} slots shown)`, grid);
  }
  if (target.startsWith('node:')) {
    // node:<id or title>, node:<title>:expand = the › button of a collapsed group card. When the canvas draws the
    // cards itself (canvasRendered), the card element has no title text but carries the title as aria-label, and
    // only the active card renders its › button: for the others its place is computed (NodeGraphNodeCard: card
    // corner +5/+31 in graph units, 20 px wide; lane rows +10).
    let name = target.slice(5), part;
    if (name.endsWith(':expand')) { name = name.slice(0, -7); part = 'expand'; }
    // A canvas-rendered card element is transparent (opacity 0; the canvas paints it): it counts where it lies
    // inside the visible canvas.
    const canvas = firstVisible('.node-workspace-canvas'), area = canvas?.getBoundingClientRect();
    const shown = item => {
      if (!item.closest('.canvas-rendered')) return visible(item);
      const r = item.getBoundingClientRect();
      return !!area && r.width > 0 && r.right > area.left && r.left < area.right && r.bottom > area.top && r.top < area.bottom;
    };
    const cards = [...document.querySelectorAll('.node-workspace-node[data-node-id]')].filter(shown);
    const title = item => item.getAttribute('aria-label')?.split(': ')[0] ?? item.querySelector('.node-workspace-node-title')?.textContent.trim();
    const card = cards.find(item => item.dataset.nodeId === name || item.dataset.nodeId.endsWith(`/${name}`))
      ?? cards.find(item => item.querySelector('.node-workspace-node-title')?.textContent.trim() === name || item.getAttribute('aria-label') === name)
      ?? cards.find(item => title(item) === name)
      ?? cards.find(item => [...item.querySelectorAll('*')].some(child => child.children.length === 0 && child.textContent.trim() === name));
    if (!card) return missing(`no node card "${name}" on the canvas (${cards.length} cards shown: ${cards.map(title).filter(Boolean).slice(0, 12).join(', ')})`,
      firstVisible('.node-workspace-canvas'));
    if (!part) return centre(box(card));
    const button = [...document.querySelectorAll('.node-workspace-node-expand')].filter(visible)
      .find(item => item.getAttribute('aria-label') === `Expand ${title(card)} group` || item.closest('.node-workspace-node-slot') === card.closest('.node-workspace-node-slot'));
    if (button) return centre(box(button));
    const r = card.getBoundingClientRect(), scale = r.width / (parseFloat(card.style.width) || r.width);
    const left = r.left + 5 * scale, top = r.top + (card.querySelector('.node-lane-row') || card.getAttribute('aria-label')?.includes(': ') ? 10 : 31) * scale;
    const point = centre({ left, top, right: left + 20 * scale, bottom: top + 20 * scale });
    // The card renders its › button only while it is active (the pointer over it, NodeGraphCanvas activeCards):
    // a pointer move over the card now makes it active, so the button is there when a click arrives (an instant
    // pointer would otherwise press the bare card, which only selects it).
    const under = document.elementFromPoint(point.x, point.y);
    if (under) for (const type of ['pointerover', 'pointermove']) {
      under.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: point.x, clientY: point.y, pointerType: 'mouse', isPrimary: true }));
    }
    return point;
  }
  if (target.startsWith('media:')) {
    const name = target.slice(6), file = mediaFiles.find(item => item.name === name);
    const panel = firstVisible('[data-group-id="left-group"]');
    if (!file) return missing(`no media item "${name}" (media: ${mediaFiles.map(item => item.name).join(', ') || 'none'})`, panel);
    const element = firstVisible(`[data-guided-media-name="${CSS.escape(file.id)}"]`) ?? firstVisible(`[data-item-id="${CSS.escape(file.id)}"]`)
      ?? firstVisible(`[data-media-item-id="${CSS.escape(file.id)}"]`);
    return element ? centre(box(element)) : missing(`media item "${name}" is not shown in the Media panel`, panel);
  }
  const preview = () => firstVisible('[data-group-id="preview-group"]');
  if (target.startsWith('textbox-corner:') || target.startsWith('textbox-edge:')) {
    // The text box of the text clip being edited in the preview (TextPreviewChrome): its corner squares or edge handles.
    const corner = target.startsWith('textbox-corner:'), where = target.slice(corner ? 15 : 13);
    const handles = [...document.querySelectorAll(corner ? '.preview-text-bounds-vertex' : '.preview-text-bounds-edge-handle')].filter(visible).map(item => centre(box(item)));
    if (!handles.length) return missing(`no text box ${corner ? 'corners' : 'edges'} in the preview (select a text clip; the box shows while it is edited)`, preview());
    const score = {
      'top-left': h => -h.x - h.y, 'top-right': h => h.x - h.y, 'bottom-right': h => h.x + h.y, 'bottom-left': h => h.y - h.x,
      top: h => -h.y, bottom: h => h.y, left: h => -h.x, right: h => h.x,
    }[where];
    if (!score) return missing(`textbox-${corner ? 'corner' : 'edge'}: "${where}" is not ${corner ? 'top-left, top-right, bottom-right or bottom-left' : 'top, right, bottom or left'}`);
    return handles.toSorted((a, b) => score(b) - score(a))[0];
  }
  if (target.startsWith('motion-path-point:') || target.startsWith('motion-path-handle:')) {
    // The position path of the selected clip in the preview (MotionPathOverlay): key n (1 = first in time), its curve handles.
    const overlay = firstVisible('svg[data-motion-path-overlay="true"]');
    if (!overlay) return missing('no motion path in the preview (select a clip with two or more position keys)', preview());
    const timeOf = element => Number(/at ([\d.]+) seconds/.exec(element.getAttribute('aria-label') ?? '')?.[1]);
    const nodes = [...overlay.querySelectorAll('[data-motion-path-node-id]')].toSorted((a, b) => timeOf(a) - timeOf(b));
    const [n, direction] = target.slice(target.indexOf(':') + 1).split(':');
    const node = nodes[Number(n) - 1];
    if (!node) return missing(`the motion path has ${nodes.length} keys, not ${n}`, overlay);
    if (target.startsWith('motion-path-point:')) return centre(box(node));
    const word = direction === 'in' ? 'Incoming' : 'Outgoing';
    const handle = [...overlay.querySelectorAll('[data-motion-path-handle-hit-target="true"]')]
      .find(item => item.getAttribute('aria-label')?.startsWith(word) && Math.abs(timeOf(item) - timeOf(node)) < 0.002);
    return handle ? centre(box(handle)) : missing(`key ${n} of the motion path has no ${direction === 'in' ? 'incoming' : 'outgoing'} handle`, overlay);
  }
  return null;
}

// Registered with docShotSteps: one resolver per prefix, each a self-contained function (sent to the page as
// source) that hands the whole target to editorTarget.
registerTargets(Object.fromEntries(EDITOR_TARGET_PREFIXES.map(prefix => [prefix,
  // eslint-disable-next-line no-new-func
  new Function('rest', `return (${editorTarget.toString()})(${JSON.stringify(prefix)} + (rest === '' ? '' : ':' + rest));`)])));
