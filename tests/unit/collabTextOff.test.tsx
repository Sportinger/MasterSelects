// @vitest-environment jsdom
/**
 * With the part `text` off, typing in a text clip works as before typing together existed: alone and in a shared
 * project whose room lets the text typed last win (rules 1). The field commits after the same 50 ms pause, Ctrl+Z
 * stays the browser's own undo of the field, and Yjs is neither loaded nor in the main bundle.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { textEngine } from '../../src/collab/text/textEngine';
import { useSharedTextDraft } from '../../src/components/collab/sharedText/useSharedTextDraft';
import { useClipTextPlace } from '../../src/components/collab/sharedText/useRemoteTextCarets';
import { ThreeDTextTab } from '../../src/components/panels/properties/ThreeDTextTab';
import { TextTab } from '../../src/components/panels/TextTab';
import { connectSharedText } from '../../src/services/collab/text/collabText';
import { POPULAR_FONTS } from '../../src/services/googleFontsService';
import { useCollabStore } from '../../src/stores/collabStore';
import { useMediaStore } from '../../src/stores/mediaStore';
import { useTimelineStore } from '../../src/stores/timeline';
import { DEFAULT_TEXT_3D_PROPERTIES, DEFAULT_TEXT_PROPERTIES } from '../../src/stores/timeline/constants';
import { installCanvas2DMock } from '../helpers/mockCanvas2d';
import { createMockClip, createMockTrack } from '../helpers/mockData';

vi.mock('../../src/services/googleFontsService', async importOriginal => ({
  ...(await importOriginal<typeof import('../../src/services/googleFontsService')>()),
  googleFontsService: {
    loadFont: vi.fn(async () => {}),
    preloadFont: vi.fn(async () => {}),
    isFontLoaded: () => true,
    isManagedFont: () => false,
    getAvailableWeights: () => [400, 700],
  },
}));

const original = useTimelineStore.getState(),
  collab = useCollabStore.getState(),
  undoTyping = vi.fn(() => true);
const stored = (id: string) => {
  const clip = useTimelineStore.getState().clips.find(item => item.id === id);
  return clip?.textProperties?.text ?? clip?.text3DProperties?.text;
};
beforeEach(() => {
  vi.useFakeTimers();
  installCanvas2DMock();
  useTimelineStore.setState({
    clips: [
      createMockClip({ id: 'title', trackId: 'video-1', source: { type: 'text', textCanvas: document.createElement('canvas') },
        textProperties: { ...DEFAULT_TEXT_PROPERTIES, text: 'Hello', fontFamily: POPULAR_FONTS[0].family } }),
      createMockClip({ id: 'title-3d', trackId: 'video-1', meshType: 'text3d', text3DProperties: { ...DEFAULT_TEXT_3D_PROPERTIES, text: 'Deep' } }),
    ],
    tracks: [createMockTrack({ id: 'video-1' })],
    selectedClipIds: new Set(['title']),
    clipKeyframes: new Map(), keyframeRecordingEnabled: new Set(), isExporting: false, playheadPosition: 0,
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  connectSharedText(() => null);
  useCollabStore.setState(collab, true);
  useTimelineStore.setState(original, true);
});
/** A shared project in a room with rules 1: together, but no text sessions. */
function inRulesOneRoom(): void {
  useCollabStore.setState({ together: true, typingTogether: false, features: [] });
  useMediaStore.setState({ activeCompositionId: 'comp-1' });
  connectSharedText(() => ({ textSessions: null, undoTyping }));
}
/** The field is the browser's: Ctrl+Z and the browser's undo input are not taken over. */
function expectBrowserUndo(field: HTMLElement): void {
  expect(fireEvent.keyDown(field, { key: 'z', ctrlKey: true })).toBe(true);
  expect(fireEvent.keyDown(field, { key: 'z', ctrlKey: true, shiftKey: true })).toBe(true);
  expect(fireEvent.keyDown(field, { key: 'y', ctrlKey: true })).toBe(true);
  const undo = new InputEvent('beforeinput', { inputType: 'historyUndo', bubbles: true, cancelable: true });
  field.dispatchEvent(undo);
  expect(undo.defaultPrevented).toBe(false);
  expect(undoTyping).not.toHaveBeenCalled();
}
/** Same 50 ms pause as before: nothing is stored while typing goes on, the last text after the pause. */
async function expectPausedCommit(field: HTMLElement, id: string, before: string): Promise<void> {
  fireEvent.change(field, { target: { value: `${before}!` } });
  act(() => { vi.advanceTimersByTime(30); });
  fireEvent.change(field, { target: { value: `${before}!!` } });
  act(() => { vi.advanceTimersByTime(49); });
  expect(stored(id)).toBe(before);
  act(() => { vi.advanceTimersByTime(1); });
  expect(stored(id)).toBe(`${before}!!`);
}

for (const where of ['alone', 'in a room where the later text wins'] as const)
  describe(`with typing together off, ${where}`, () => {
    beforeEach(() => { if (where !== 'alone') inRulesOneRoom(); });

    it('the Text tab commits after the same pause and keeps the browser undo', async () => {
      render(<TextTab clipId="title" textProperties={useTimelineStore.getState().clips[0].textProperties!} editSelection={false} />);
      const field = screen.getByRole('textbox', { name: 'Text content' });
      await expectPausedCommit(field, 'title', 'Hello');
      expectBrowserUndo(field);
      expect(document.querySelector('.shared-text-caret')).toBeNull();
      expect(screen.queryByText(/Typing together is not on/)).toBeNull();
    });

    it('the 3D text tab commits after the same pause and keeps the browser undo', async () => {
      render(<ThreeDTextTab clipId="title-3d" text3DProperties={useTimelineStore.getState().clips[1].text3DProperties!} />);
      const field = screen.getByRole('textbox', { name: '3D text content' });
      await expectPausedCommit(field, 'title-3d', 'Deep');
      expectBrowserUndo(field);
    });

    it('the preview field commits every input at once, as before, and keeps the browser undo', () => {
      // The preview editor's own options (TextPreviewEditor.tsx): no pause, the place from useClipTextPlace.
      function PreviewField() {
        const ref = useRef<HTMLTextAreaElement>(null),
          place = useClipTextPlace('title'),
          value = useTimelineStore(state => state.clips[0].textProperties!.text);
        const { text, onChange } = useSharedTextDraft({
          owner: 'title', value, place, textareaRef: ref, read: () => stored('title'),
          commit: (owner, next) => useTimelineStore.getState().updateTextProperties(owner, { text: next }),
        });
        expect(place).toBeNull();
        return <textarea aria-label="Preview text" ref={ref} value={text} onChange={onChange} />;
      }
      render(<PreviewField />);
      const field = screen.getByRole('textbox', { name: 'Preview text' });
      fireEvent.change(field, { target: { value: 'Hello!' } });
      expect(stored('title')).toBe('Hello!');
      expectBrowserUndo(field);
    });

    it('loads no Yjs', () => {
      expect(textEngine()).toBeNull();
    });
  });

describe('Yjs in the build', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap(name => {
      const full = path.join(dir, name);
      return statSync(full).isDirectory() ? files(full) : /\.tsx?$/.test(name) ? [full] : [];
    });
  const sources = files(path.resolve('src')).map(file => [path.relative(process.cwd(), file).replace(/\\/g, '/'), readFileSync(file, 'utf8')] as const);

  it('only two modules import it, and nothing imports them except on demand, so it stays out of the main bundle', () => {
    expect(sources.filter(([, text]) => /from ['"]yjs['"]|import\(['"]yjs['"]\)/.test(text)).map(([file]) => file).toSorted())
      .toEqual(['src/collab/text/textSessions.ts', 'src/collab/text/yjsTextEngine.ts']);
    // The checks themselves: a static import is found, a dynamic one and a type import are not.
    expect(/(?:import|export)\s+(?!type\b)[^;'"]*?from\s+['"][^'"]*\/(?:yjsTextEngine|textSessions)['"]/.test("import { a } from './textSessions';")).toBe(true);
    const staticImport = /(?:import|export)\s+(?!type\b)[^;'"]*?from\s+['"][^'"]*\/(?:yjsTextEngine|textSessions)['"]/;
    const yjsModules = ['src/collab/text/textSessions.ts', 'src/collab/text/yjsTextEngine.ts'];
    expect(sources.filter(([file, text]) => !yjsModules.includes(file) && staticImport.test(text)).map(([file]) => file)).toEqual([]);
  });
});
