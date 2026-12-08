// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { SEGMENT_SECONDS, SLOT_BYTES, packSegment, segmentCount, streamBytes, streamHeader, streamSlot, unpackSegment, type StreamInfo } from '../../src/collab/media/streamFile';
import { TabFiles } from '../../src/services/collab/media/tabFiles';
import { RemoteFile, isStandIn, markStandIn } from '../../src/services/mediaRuntime/remoteFile';

const info: StreamInfo = { duration: 7201.3, video: { codec: 'vp09.00.31.08', description: null, width: 1280, height: 720, fps: 25 }, audio: { channels: 2 } };
const boxes = (bytes: Uint8Array): [string, number][] => { const view = new DataView(bytes.buffer, bytes.byteOffset), found: [string, number][] = []; for (let at = 0; at < bytes.length;) { const size = view.getUint32(at); found.push([String.fromCharCode(...bytes.subarray(at + 4, at + 8)), size]); at += size; } return found; };

describe('preview file of media on another device', () => {
  it('has a fixed layout for the whole length before any piece exists', () => {
    const header = streamHeader(info);
    expect(segmentCount(info)).toBe(Math.ceil(info.duration / SEGMENT_SECONDS));
    expect(boxes(header).map(([type]) => type)).toEqual(['ftyp', 'moov', 'sidx']);
    expect(streamBytes(header, info)).toBe(header.length + segmentCount(info) * SLOT_BYTES);
  });
  it('carries a piece unchanged and fills its slot exactly', () => {
    const segment = { video: [{ data: Uint8Array.of(1, 2, 3), duration: 0.04, key: true }, { data: Uint8Array.of(4), duration: 0.04, key: false }], audio: [{ data: Uint8Array.of(5, 6), duration: 0.02, key: true }] };
    const received = unpackSegment(packSegment(segment));
    expect(received.video.map(sample => [...sample.data])).toEqual([[1, 2, 3], [4]]); expect([...received.audio[0]!.data]).toEqual([5, 6]);
    const slot = streamSlot(info, 5, received)!;
    expect(slot.length).toBe(SLOT_BYTES); expect(boxes(slot).map(([type]) => type)).toEqual(['moof', 'mdat', 'free']);
    expect(streamSlot(info, 5, { video: [{ data: new Uint8Array(SLOT_BYTES), duration: 2, key: true }], audio: [] })).toBeNull();
    expect(() => unpackSegment(packSegment(segment).slice(0, -1))).toThrow();
  });
  it('reads like a local file and is never taken for the original', async () => {
    const content = Uint8Array.from({ length: 1000 }, (_, at) => at % 251);
    const file = new RemoteFile({ id: 'a', name: 'a.mp4', type: 'video/mp4', size: 1000, read: async (start, end) => content.slice(start, Math.min(end, start + 64)) });
    expect(file.size).toBe(1000);
    expect([...new Uint8Array(await file.slice(100, 400).slice(50, -50).arrayBuffer())]).toEqual([...content.slice(150, 350)]);
    expect(isStandIn(file)).toBe(true); expect(isStandIn(markStandIn(new File(['x'], 'x')))).toBe(true); expect(isStandIn(new File(['x'], 'x'))).toBe(false);
  });
});

describe('media between tabs of one browser', () => {
  it('asks the tabs that have the file and only answers for the same project', async () => {
    // Node cannot send a File through its BroadcastChannel; browsers can.
    const lines = new Set<Line>();
    class Line { onmessage: ((event: { data: unknown }) => void) | null = null; readonly name: string; constructor(name: string) { this.name = name; lines.add(this); } postMessage(data: unknown): void { for (const line of lines) if (line !== this && line.name === this.name) queueMicrotask(() => line.onmessage?.({ data })); } close(): void { lines.delete(this); } }
    vi.stubGlobal('BroadcastChannel', Line);
    const file = new File(['abc'], 'a.mp4'), asked: string[] = [], tab = (project: string, own: File | null) => new TabFiles(project, async media => { asked.push(`${project} ${media}`); return own; });
    const tabs = [tab('p', null), tab('p', null), tab('p', file), tab('other', new File(['x'], 'x'))];
    try { expect(await (await tabs[0]!.ask('m'))?.text()).toBe('abc'); expect(asked.toSorted()).toEqual(['p m', 'p m']); const last = tabs[3]!.ask('m'); tabs[3]!.close(); expect(await last).toBeNull(); } finally { tabs.slice(0, 3).forEach(each => each.close()); vi.unstubAllGlobals(); }
  });
});
