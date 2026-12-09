import { describe, expect, it } from 'vitest';
import { maskDiagnosticText, maskDiagnosticValue } from '../../src/services/diagnostics/diagnosticNameMask';
import { buildRuntimeFingerprint, normalizeErrorMessage } from '../../src/services/diagnostics/diagnosticFingerprint';

// On 2026-12-09 about 2 % of the stored error reports carried a media file name (in the message or in the
// last log lines); the privacy policy could only say they "may contain file names". Names are now masked
// before sending (and again on the server); the extension stays so the report still says what kind of file.

const NAMED: Array<[string, string]> = [
  ['Failed to write Raw/Interview Anna 3.mp4: QuotaExceededError', 'Failed to write <path>/<file>.mp4: QuotaExceededError'],
  ['Could not decode clip Hochzeit Müller final.mov at 12.5s', 'Could not decode clip <file>.mov at 12.5s'],
  ["Export failed: 'Sommer Urlaub (2).MP4' has no video track", "Export failed: '<file>.MP4' has no video track"],
  ['Export failed: „Probe 7.mkv“ cannot be read', 'Export failed: „<file>.mkv“ cannot be read'],
  ['Opened C:\\Users\\anna\\Videos\\take.mov and /home/anna/proj/x.wav', 'Opened <path>/<file>.mov and <path>/<file>.wav'],
  ['Cannot import 3 files: a.jpg, b.png, c.heic', 'Cannot import 3 files: <file>.jpg, <file>.png, <file>.heic'],
  ['Failed to load video: https://cdn.example.com/u/42/My%20Trip.mp4?sig=1', 'Failed to load video: https://cdn.example.com/u/42/<file>.mp4?sig=1'],
  ['Splat scan_garden.ply has 0 points', 'Splat <file>.ply has 0 points'],
  ['[Import] {"fileName":"secret plan.mkv","mediaFileId":"m-123","name":"TypeError"}',
    '[Import] {"fileName":"<name>","mediaFileId":"m-123","name":"TypeError"}'],
  ['Cannot open /Users/anna/Movies', 'Cannot open <path>'],
  ["Clip 'Anna Interview' has no source", "Clip '<name>' has no source"],
  ['Projekt „Hochzeit Müller“ konnte nicht geladen werden', 'Projekt „<name>“ konnte nicht geladen werden'],
];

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

  it('replaces name and path fields in structured data, keeps ids, numbers and error names', () => {
    expect(maskDiagnosticValue({
      extra: { clipId: 'clip-1', clipName: 'Anna', fileName: 'Anna.mov', frame: 12, nested: [{ path: 'Raw/x', note: 'see a.wav' }] },
      name: 'TypeError',
    })).toEqual({
      extra: { clipId: 'clip-1', clipName: '<name>', fileName: '<name>', frame: 12, nested: [{ path: '<name>', note: 'see <file>.wav' }] },
      name: 'TypeError',
    });
  });

  it('puts one failure into one group whatever file it hit, and leaves groups without names as they were', () => {
    const descriptor = (message: string) => ({ component: 'ExportRunController', errorName: 'Error', message, stage: 'logger_error' });
    expect(buildRuntimeFingerprint(descriptor("Export failed: 'Anna 1.mp4' has no video track")))
      .toBe(buildRuntimeFingerprint(descriptor("Export failed: 'Beach day.mp4' has no video track")));
    // The name mask runs before the old normalization and changes nothing else.
    expect(normalizeErrorMessage("Cannot read properties of undefined (reading 'clips') at 12")).toBe("Cannot read properties of undefined (reading 'clips') at <n>");
  });
});
