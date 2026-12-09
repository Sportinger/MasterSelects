/**
 * Removes file names, paths and names from error reports before they leave the editor, and once more on the
 * server for older clients (functions/api/analytics/diagnostics.ts). The extension stays, so the report still
 * says what kind of file failed; app assets under /assets/, stack frames, codecs and mime types stay readable.
 * Pure: no browser API, shared by the client reporter, the fingerprint and the Pages Function.
 *
 * Two layers. The editor knows the names in the project (media, clips, compositions, folders, tracks, the
 * project): `createKnownNameMatcher` replaces those exactly wherever they appear. Everything else falls to
 * the pattern rules, which err on masking too much: a file token takes every word before it back to the last
 * word that belongs to the message ("decode", "for", "Datei", ...) or a separator.
 */

const EXTENSIONS = [
  // video
  'mp4', 'm4v', 'mov', 'qt', 'mkv', 'webm', 'avi', 'wmv', 'flv', 'mxf', 'mts', 'm2ts', '3gp', 'mpg', 'mpeg', 'ogv', 'r3d', 'braw',
  // audio
  'wav', 'mp3', 'm4a', 'aac', 'flac', 'ogg', 'oga', 'opus', 'aif', 'aiff', 'wma',
  // image
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'tif', 'tiff', 'heic', 'heif', 'avif', 'bmp', 'exr', 'hdr', 'dpx', 'psd', 'svg',
  // 3D and splats
  'glb', 'gltf', 'obj', 'fbx', 'ply', 'splat', 'spz', 'ksplat', 'usdz', 'stl', 'abc',
  // text, subtitles, documents, projects, looks, fonts
  'srt', 'vtt', 'ass', 'pdf', 'doc', 'docx', 'txt', 'csv', 'json', 'zip', 'msproj', 'cube', '3dl', 'ttf', 'otf', 'lottie',
].join('|');

export const MASKED_FILE = '<file>';
export const MASKED_PATH = '<path>';
export const MASKED_NAME = '<name>';

/** Fields whose string value is a user-chosen name or a location; ids such as clipId or mediaFileId stay. */
const NAME_KEYS = new Set([
  'name', 'title', 'label', 'filename', 'filepath', 'path', 'relativepath', 'webkitrelativepath', 'originalname',
  'displayname', 'projectname', 'projectpath', 'clipname', 'medianame', 'foldername', 'folderpath', 'trackname',
  'compositionname', 'absolutepath', 'sourcerelativepath',
]);
/** Error and exception class names stay readable in serialized errors ({"name":"TypeError"}). */
const ERROR_CLASS_NAME = /^[A-Za-z]*(?:Error|Exception)$/;
/** Subtrees the editor fills from the device, never from the project: GPU startup attempts carry code labels. */
const DEVICE_SUBTREES = new Set(['webgpu']);

/**
 * Words after which a file name starts. A file token takes every word back to the last of these, so the
 * message keeps its verb and the whole name goes, even with spaces: "decode Mein Interview 3.mp4". Only words
 * that rarely occur inside names: no prepositions ("Interview mit Anna"), no nouns such as "video" or "clip";
 * those are masked with the name. A name that contains one of these verbs keeps the part before it, which is
 * why the editor first replaces the names it knows exactly.
 */
const MESSAGE_WORD_LIST = [
  'decode', 'decoding', 'encode', 'encoding', 'write', 'writing', 'read', 'reading', 'load', 'loading', 'open', 'opening',
  'import', 'importing', 'export', 'exporting', 'save', 'saving', 'find', 'parse', 'parsing', 'play', 'playing',
  'copy', 'move', 'delete', 'replace', 'relink', 'analyse', 'analyze', 'convert', 'upload', 'download', 'demux', 'probe',
  'opened', 'loaded', 'imported', 'exported', 'saved', 'decoded', 'written', 'copied', 'moved', 'deleted',
  'failed', 'fehlgeschlagen', 'error', 'fehler', 'file', 'files', 'datei', 'dateien', 'named', 'called',
  'laden', 'lesen', 'schreiben', 'öffnen', 'importieren', 'exportieren', 'speichern', 'dekodieren',
];
const MESSAGE_WORDS = MESSAGE_WORD_LIST.join('|');
/** Words for the thing a quoted name names: clip 'Anna', Projekt „Hochzeit“. */
const LABEL_WORD_LIST = [
  'clips?', 'projects?', 'projekts?', 'compositions?', 'comps?', 'tracks?', 'files?', 'dateien', 'datei', 'media',
  'folders?', 'ordner', 'layers?', 'sequences?', 'markers?', 'spur', 'sources?', 'inputs?', 'images?', 'videos?', 'audio',
];

const QUOTES = `"'\`“”„‚‘’«»`;
const LETTER = '[\\p{L}\\p{N}_]';
// "fileName":"…" in serialized JSON, as console arguments reach the breadcrumbs.
const JSON_NAME_FIELD = /"([A-Za-z]+)"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
// A quoted name with an extension: 'My Clip 3.mp4' or “C:\Video\take.mov”.
const QUOTED_FILE = new RegExp(`([${QUOTES}])[^${QUOTES}\\n]{0,240}?\\.(${EXTENSIONS})(?=[${QUOTES}])`, 'giu');
// A quoted name without an extension right after the thing it names: clip 'Anna', Projekt „Hochzeit“.
const QUOTED_LABEL = new RegExp(
  `(?<!${LETTER})(${LABEL_WORD_LIST.join('|')})(\\s*:?\\s*)([${QUOTES}])[^${QUOTES}\\n]{1,160}([${QUOTES}])`,
  'giu',
);
// The last path segment of a URL, unless it is one of the app's own assets.
const URL_FILE = new RegExp(`(https?:\\/\\/[^\\s'"\`<>]*?\\/)([^\\s/'"\`<>?#]+)\\.(${EXTENSIONS})(?!${LETTER})`, 'giu');
// Every other file token: the extension, and the name in front of it found by scanning back (see maskFileTokens).
const FILE_EXTENSION = new RegExp(`\\.(${EXTENSIONS})(?!${LETTER})`, 'giu');
const MESSAGE_WORD = new RegExp(`(?<!${LETTER})(?:${MESSAGE_WORDS})(?!${LETTER})`, 'giu');
// Characters that end a name on its left: separators, brackets, quotes and placeholders of earlier rules.
const NAME_STOP = new Set([...'\n\r\t:;,()[]{}=|<>', ...QUOTES]);
const ABSOLUTE_PATH = /(?:\b[A-Za-z]:\\|file:\/\/\/|(?<![\w.])\/(?:home|Users|Volumes|media|mnt)\/)[^\s'"`<>|]*/g;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Finds where the name before `end` (the position of the extension dot) starts, or -1 when there is none. */
function nameStart(text: string, end: number): number {
  let start = end;
  for (;;) {
    while (start > 0 && !NAME_STOP.has(text[start - 1])) start -= 1;
    // A drive letter ("C:\\", "D:/") is part of the path, not a separator.
    if (start >= 2 && text[start - 1] === ':' && /[\\/]/.test(text[start] ?? '')
      && /[A-Za-z]/.test(text[start - 2]) && !/[\p{L}\p{N}]/u.test(text[start - 3] ?? '')) {
      start -= 2;
      continue;
    }
    break;
  }
  // A URL keeps its own rule; a token that is part of one is left alone.
  if (/:\/\//.test(text.slice(Math.max(0, start - 8), end))) return -1;
  let cut = start;
  for (const match of text.slice(start, end).matchAll(MESSAGE_WORD)) {
    const wordEnd = start + (match.index ?? 0) + match[0].length;
    // The word must leave something before the extension: in "import Export.mp4" the name is "Export".
    if (/\S/.test(text.slice(wordEnd, end))) cut = wordEnd;
  }
  while (cut < end && /\s/.test(text[cut])) cut += 1;
  return cut < end ? cut : -1;
}

function maskFileTokens(text: string): string {
  let result = '';
  let last = 0;
  for (const match of text.matchAll(FILE_EXTENSION)) {
    const dot = match.index ?? 0;
    if (dot < last) continue;
    const start = nameStart(text, dot);
    // A second extension of a name already masked ("a.json.mp4") stays attached to it.
    if (start < 0 || start < last || text[start - 1] === '>' || text.slice(start, dot).endsWith('>')) continue;
    const name = text.slice(start, dot);
    result += text.slice(last, start) + (/[\\/]/.test(name) ? `${MASKED_PATH}/` : '') + `${MASKED_FILE}.${match[1]}`;
    last = dot + match[0].length;
  }
  return result + text.slice(last);
}

/** Exact replacement of names the editor knows. Build it once per change of the name list. */
export interface KnownNameMatcher {
  readonly pattern: RegExp;
}

const DEFAULT_NAME = /^(?:video|audio|midi|score|track|spur|composition|comp|main comp|clip|layer)\s*\d*$/i;
const FILE_NAME = new RegExp(`^(.*)\\.(${EXTENSIONS})$`, 'iu');
const MESSAGE_WORD_EXACT = new RegExp(`^(?:${MESSAGE_WORDS})$`, 'iu');
const LABEL_WORD_EXACT = new RegExp(`^(?:${LABEL_WORD_LIST.join('|')})$`, 'iu');

/**
 * Compiles the known names (and each file name without its extension) into one pattern, longest first.
 * Names shorter than 3 characters and generic defaults ("Video 1", "Main Comp") are skipped, and a name only
 * matches as a whole word, so "a" or "Clip" never cut a message apart. A name that is itself a word of the
 * messages ("Export", "Datei") or one of the `reservedWords` (log module names such as "ExportRunController")
 * is skipped too, so it cannot erase the message around it; the pattern rule still catches "Export.mp4".
 */
export function createKnownNameMatcher(names: Iterable<string>, reservedWords: Iterable<string> = []): KnownNameMatcher | null {
  const reserved = new Set([...reservedWords].map((word) => word.toLowerCase()));
  const usable = (name: string) => name.length >= 3 && !DEFAULT_NAME.test(name) && !reserved.has(name.toLowerCase())
    && !MESSAGE_WORD_EXACT.test(name) && !LABEL_WORD_EXACT.test(name);
  const variants = new Set<string>();
  for (const raw of names) {
    const name = typeof raw === 'string' ? raw.trim() : '';
    if (name.length > 300) continue;
    if (usable(name)) variants.add(name);
    const stem = FILE_NAME.exec(name)?.[1]?.trim();
    if (stem && usable(stem)) variants.add(stem);
  }
  if (variants.size === 0) return null;
  const alternatives = [...variants].sort((a, b) => b.length - a.length).map(escapeRegExp);
  return { pattern: new RegExp(`(?<!${LETTER})(?:${alternatives.join('|')})(?!${LETTER})`, 'giu') };
}

function maskKnownNames(text: string, known: KnownNameMatcher): string {
  return text.replace(known.pattern, (match) => {
    const extension = FILE_NAME.exec(match)?.[2];
    return extension ? `${MASKED_FILE}.${extension}` : MASKED_NAME;
  });
}

/** Masks known names, file names (keeping the extension), paths and named JSON fields in one string. Idempotent. */
export function maskDiagnosticText(text: string, known: KnownNameMatcher | null = null): string {
  if (!text) return text;
  const withoutKnown = known ? maskKnownNames(text, known) : text;
  return maskFileTokens(withoutKnown
    .replace(JSON_NAME_FIELD, (match, key: string, value: string) => (
      NAME_KEYS.has(key.toLowerCase()) && !ERROR_CLASS_NAME.test(value) && value !== MASKED_NAME
        ? `"${key}":"${MASKED_NAME}"`
        : match))
    .replace(QUOTED_FILE, (_match, quote: string, extension: string) => `${quote}${MASKED_FILE}.${extension}`)
    .replace(QUOTED_LABEL, (match, word: string, gap: string, open: string, close: string) => (
      match.endsWith(`${MASKED_NAME}${close}`) ? match : `${word}${gap}${open}${MASKED_NAME}${close}`))
    .replace(URL_FILE, (match, prefix: string, _name: string, extension: string) => (
      /\/assets\//i.test(prefix) ? match : `${prefix}${MASKED_FILE}.${extension}`)))
    .replace(ABSOLUTE_PATH, MASKED_PATH);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;
}

/** Masks every string in a JSON-like value and replaces the values of name and path fields. */
export function maskDiagnosticValue<T>(value: T, known: KnownNameMatcher | null = null, depth = 0): T {
  if (typeof value === 'string') return maskDiagnosticText(value, known) as T;
  if (depth > 8 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => maskDiagnosticValue(item, known, depth + 1)) as T;
  if (!isPlainRecord(value)) return value;
  const masked: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (DEVICE_SUBTREES.has(key)) {
      masked[key] = item;
      continue;
    }
    masked[key] = typeof item === 'string' && NAME_KEYS.has(key.toLowerCase()) && !ERROR_CLASS_NAME.test(item)
      ? MASKED_NAME
      : maskDiagnosticValue(item, known, depth + 1);
  }
  return masked as T;
}
