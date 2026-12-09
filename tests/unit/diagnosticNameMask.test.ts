import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createKnownNameMatcher, maskDiagnosticText, maskDiagnosticValue } from '../../src/services/diagnostics/diagnosticNameMask';
import { buildRuntimeFingerprint, normalizeErrorMessage } from '../../src/services/diagnostics/diagnosticFingerprint';

// On 2026-12-09 about 2 % of the stored error reports carried a media file name (in the message or in the
// last log lines); the privacy policy could only say they "may contain file names". Names are now masked
// before sending (and again on the server); the extension stays so the report still says what kind of file.

const NAMED: Array<[string, string]> = [
  // Cases from the review on 2026-12-09: unquoted names with spaces kept all but their last word.
  ['Failed to decode Mein Interview 3.mp4', 'Failed to decode <file>.mp4'],
  ['Export failed for Hochzeit Müller final.mov: codec missing', 'Export failed <file>.mov: codec missing'],
  ['Datei: Interview mit Anna Schmidt.mp4 nicht lesbar', 'Datei: <file>.mp4 nicht lesbar'],
  ['Failed to write Footage/Tag 2/Kamera A/IMG_0042.MOV', 'Failed to write <path>/<file>.MOV'],
  ['Failed to write Raw/Interview Anna 3.mp4: QuotaExceededError', 'Failed to write <path>/<file>.mp4: QuotaExceededError'],
  ['Could not decode clip Hochzeit Müller final.mov at 12.5s', 'Could not decode <file>.mov at 12.5s'],
  ['Konnte Größenänderung Ü.mov nicht laden', '<file>.mov nicht laden'],
  ['Failed to load 🎉 Party 2024.webm', 'Failed to load <file>.webm'],
  ['Failed to read a.wav', 'Failed to read <file>.wav'],
  ['Failed to import Export.mp4', 'Failed to import <file>.mp4'],
  ["Export failed: 'Sommer Urlaub (2).MP4' has no video track", "Export failed: '<file>.MP4' has no video track"],
  ['Export failed: „Probe 7.mkv“ cannot be read', 'Export failed: „<file>.mkv“ cannot be read'],
  ['Opened C:\\Users\\anna\\Videos\\take.mov', 'Opened <path>/<file>.mov'],
  ['Cannot import 3 files: a.jpg, b.png, c.heic', 'Cannot import 3 files: <file>.jpg, <file>.png, <file>.heic'],
  ['Failed to load video: https://cdn.example.com/u/42/My%20Trip.mp4?sig=1', 'Failed to load video: https://cdn.example.com/u/42/<file>.mp4?sig=1'],
  ['[Import] {"fileName":"secret plan.mkv","mediaFileId":"m-123","name":"TypeError","title":"Anna"}',
    '[Import] {"fileName":"<name>","mediaFileId":"m-123","name":"TypeError","title":"<name>"}'],
  ['Cannot open /Users/anna/Movies', 'Cannot open <path>'],
  ['Failed to parse Anna.mov.json', 'Failed to parse <file>.mov.json'],
  ["Clip 'Anna Interview' has no source", "Clip '<name>' has no source"],
  ['Projekt „Hochzeit Müller“ konnte nicht geladen werden', 'Projekt „<name>“ konnte nicht geladen werden'],
];

/** Words directly before a masked file must belong to the message, never to the name. */
const MESSAGE_WORD_BEFORE_FILE = /(?:^|[\s:;,(\[{=|'"„“‘’/])(?:<path>\/)?<file>\./u;

const UNCHANGED = [
  "TypeError: Cannot read properties of undefined (reading 'width')",
  'at FrameExporter.run (https://www.masterselects.com/assets/index-abc123.js:1:2345)',
  'Failed to load img: https://www.masterselects.com/assets/logo-x1.svg',
  'Failed to fetch dynamically imported module: /assets/App-1.js',
  'VideoDecoder config avc1.64001f mp4a.40.2 unsupported; mime video/mp4',
  'NotReadableError: The requested file could not be read',
  'WebGPU device lost (reason: unknown) after 3 frames at 1920x1080',
  'objectStore "media" not found; e.g. version 3.6.9',
];

describe('diagnostic name mask', () => {
  it.each(NAMED)('masks %s', (input, expected) => {
    expect(maskDiagnosticText(input)).toBe(expected);
    expect(maskDiagnosticText(expected), 'idempotent').toBe(expected);
  });

  it.each(UNCHANGED)('keeps %s', (input) => {
    expect(maskDiagnosticText(input)).toBe(input);
  });

  it('leaves no name word in front of a masked file', () => {
    for (const [input] of NAMED) {
      const masked = maskDiagnosticText(input);
      for (const match of masked.matchAll(/(\S+)\s+(?:<path>\/)?<file>\./gu)) {
        // A separator, or a word of the message: never part of the name.
        expect(/[:,;(]$/.test(match[1]) || ['decode', 'write', 'read', 'load', 'import', 'parse', 'Opened', 'failed'].includes(match[1]),
          `${input} -> ${masked}`).toBe(true);
      }
      expect(MESSAGE_WORD_BEFORE_FILE.test(masked) || !masked.includes('<file>.'), masked).toBe(true);
    }
  });

  it('replaces name, title, label and path fields in structured data, keeps ids, numbers and error class names', () => {
    expect(maskDiagnosticValue({
      extra: { clipId: 'clip-1', clipName: 'Anna', fileName: 'Anna.mov', frame: 12, nested: [{ path: 'Raw/x', note: 'see a.wav' }] },
      name: 'Hochzeit', label: 'Interview', title: 'Probe', error: { name: 'TypeError' },
    })).toEqual({
      extra: { clipId: 'clip-1', clipName: '<name>', fileName: '<name>', frame: 12, nested: [{ path: '<name>', note: '<file>.wav' }] },
      name: '<name>', label: '<name>', title: '<name>', error: { name: 'TypeError' },
    });
    const gpu = { webgpu: { startup: { attempts: [{ label: 'high-performance', result: 'adapter', ms: 12 }] } } };
    expect(maskDiagnosticValue(gpu), 'device data keeps its code labels').toEqual(gpu);
  });

  it('replaces the names the editor knows exactly, with and without extension, longest first and only as whole words', () => {
    const known = createKnownNameMatcher(['Mein Interview 3.mp4', 'Hochzeit Müller', 'Open Air.wav', 'ab', 'Video 1', 'Main Comp', 'Clip']);
    expect(maskDiagnosticText('Failed to load Open Air.wav while Mein Interview 3 played', known))
      .toBe('Failed to load <file>.wav while <name> played');
    expect(maskDiagnosticText('Composition Hochzeit Müller has no clips on Video 1', known))
      .toBe('Composition <name> has no clips on Video 1');
    expect(maskDiagnosticText('Clip about abc', known), 'short and generic names never match').toBe('Clip about abc');
    expect(maskDiagnosticText('Hochzeit Müllerin', known), 'whole words only').toBe('Hochzeit Müllerin');
    expect(createKnownNameMatcher(['ab', 'Video 2'])).toBeNull();
  });

  it('skips known names that are message words, label words or log module names, so the message stays readable', () => {
    const known = createKnownNameMatcher(['Export', 'Datei', 'Clips', 'ExportRunController', 'Anna'], ['ExportRunController', 'FrameExporter']);
    expect(maskDiagnosticText('Export failed in ExportRunController for Anna', known)).toBe('Export failed in ExportRunController for <name>');
    expect(maskDiagnosticText('Failed to import Export.mp4', known), 'the pattern rule still masks the file').toBe('Failed to import <file>.mp4');
    expect(createKnownNameMatcher(['export', 'Datei', 'FrameExporter'], ['FrameExporter'])).toBeNull();
  });

  it('puts one failure into one group whatever file it hit, and leaves groups without names as they were', () => {
    const descriptor = (message: string) => ({ component: 'ExportRunController', errorName: 'Error', message, stage: 'logger_error' });
    expect(buildRuntimeFingerprint(descriptor("Export failed: 'Anna 1.mp4' has no video track")))
      .toBe(buildRuntimeFingerprint(descriptor("Export failed: 'Beach day.mp4' has no video track")));
    // The name mask runs before the old normalization and changes nothing else.
    expect(normalizeErrorMessage("Cannot read properties of undefined (reading 'clips') at 12")).toBe("Cannot read properties of undefined (reading 'clips') at <n>");
  });
});

// The real reporter with the editor's names registered: the store-backed supplier feeds the exact layer.
describe('reporter with known names', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('sends neither a known clip name without extension nor a file name, and survives a failing supplier', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => new Response('{}', { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.resetModules();
    const reporter = await import('../../src/services/diagnostics/diagnosticReporter');
    reporter.installRuntimeDiagnosticReporting();
    const { Logger } = await import('../../src/services/logger');
    Logger.create('ExportRunController'); // registers itself as the export module does when it loads
    reporter.setDiagnosticKnownNamesSupplier(() => ['Hochzeit Müller', 'Open Air.wav', 'Export', 'ExportRunController']);
    reporter.reportRuntimeError({ message: 'Export failed in ExportRunController', stage: 'name_test_0' });
    reporter.reportRuntimeError({ message: 'Clip Hochzeit Müller lost Open Air.wav', stage: 'name_test', extra: { label: 'Probe' } });
    reporter.setDiagnosticKnownNamesSupplier(() => { throw new Error('store not ready'); });
    reporter.reportRuntimeError({ message: 'Failed to decode Mein Interview 3.mp4', stage: 'name_test_2' });
    await vi.advanceTimersByTimeAsync(2_000);
    const events = fetchMock.mock.calls.flatMap(([, init]) => JSON.parse(String((init as RequestInit).body)).events as Array<Record<string, unknown>>);
    expect(events.map((event) => event.message)).toEqual(['Export failed in ExportRunController', 'Clip <name> lost <file>.wav', 'Failed to decode <file>.mp4']);
    expect(JSON.stringify(events)).not.toMatch(/Hochzeit|Open Air|Interview|Probe/);
  });

  it('follows the stores: a clip renamed after start is masked in the next report', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => new Response('{}', { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.resetModules();
    const reporter = await import('../../src/services/diagnostics/diagnosticReporter');
    // The setup mocks the media store without subscriptions; a small real store with the same slice stands in.
    const { create } = await import('zustand');
    const { subscribeWithSelector } = await import('zustand/middleware');
    const useMediaStore = create(subscribeWithSelector(() => ({ files: [], folders: [], compositions: [], currentProjectName: '' })));
    vi.doMock('../../src/stores/mediaStore', () => ({ useMediaStore }));
    const { useTimelineStore } = await import('../../src/stores/timeline');
    const { installDiagnosticKnownNames } = await import('../../src/services/diagnostics/diagnosticKnownNames');
    reporter.installRuntimeDiagnosticReporting();
    useMediaStore.setState({ currentProjectName: 'Sommerfest Kita' });
    installDiagnosticKnownNames();
    useTimelineStore.setState({ clips: [{ id: 'c1', name: 'Rede der Leiterin' } as never] });
    reporter.reportRuntimeError({ message: 'Rede der Leiterin has no frames in Sommerfest Kita', stage: 'store_names' });
    await vi.advanceTimersByTimeAsync(2_000);
    const [event] = fetchMock.mock.calls.flatMap(([, init]) => JSON.parse(String((init as RequestInit).body)).events as Array<Record<string, unknown>>);
    expect(event.message).toBe('<name> has no frames in <name>');
    vi.doUnmock('../../src/stores/mediaStore');
  }, 60_000); // the first timeline import takes over 15 s on a busy machine
});

// Warnings and errors reach the report. In the modules that most often logged names (counted on 2026-12-09),
// a name in the text stands in quotes after the word for it (file "…", clip "…"), which the mask always
// removes; the local console still shows it. A bare ${file.name} in the text would depend on its extension.
describe('log texts that reach error reports', () => {
  const ROOTS = ['src/stores/mediaStore', 'src/services/compositionRender', 'src/services/compositionRenderer.ts', 'src/services/project/core'];
  const files = (path: string): string[] => statSync(path).isDirectory()
    ? readdirSync(path).flatMap((entry) => files(join(path, entry)))
    : /\.tsx?$/.test(path) ? [path] : [];
  const NAME_IN_TEXT = /log\.(?:warn|error)\(\s*`([^`]*)`/g;

  it('quote every name they interpolate', () => {
    const offenders: string[] = [];
    for (const file of ROOTS.flatMap(files)) {
      for (const match of readFileSync(file, 'utf8').matchAll(NAME_IN_TEXT)) {
        const text = match[1];
        for (const name of text.matchAll(/\$\{[^}]*(?:\.name|\.displayName|fileName)\}/g)) {
          const before = text.slice(0, name.index);
          if (!/(?:files?|clips?|compositions?|sequences?|folders?|projects?|tracks?|sources?|images?)\s*"$/i.test(before)) offenders.push(`${file}: ${text.slice(0, 90)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('masks the quoted form', () => {
    expect(maskDiagnosticText('Failed to write file "Interview Anna" into Raw:')).toBe('Failed to write file "<name>" into Raw:');
    expect(maskDiagnosticText('PRECISE export preparation could not load video source "Anna Take".')).toBe('PRECISE export preparation could not load video source "<name>".');
  });
});

