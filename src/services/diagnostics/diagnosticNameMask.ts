/**
 * Removes file names, paths and named fields from error reports before they leave the editor, and once more
 * on the server for older clients (functions/api/analytics/diagnostics.ts). The extension stays, so the
 * report still says what kind of file failed; app assets under /assets/ and stack frames stay readable.
 * Pure: no browser API, shared by the client reporter, the fingerprint and the Pages Function.
 *
 * Not reliable for a clip or project name without an extension inside free text; the privacy policy says so.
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

/** Fields whose value is a user-chosen name or a location; ids such as clipId or mediaFileId stay. */
const NAME_KEYS = new Set([
  'filename', 'filepath', 'path', 'relativepath', 'webkitrelativepath', 'originalname', 'displayname',
  'projectname', 'projectpath', 'clipname', 'medianame', 'foldername', 'folderpath', 'trackname', 'compositionname',
]);

const QUOTES = `"'\`“”„‚‘’`;
// A key from NAME_KEYS in serialized JSON, as console arguments reach the breadcrumbs: "fileName":"…".
const JSON_NAME_FIELD = /"([A-Za-z]+)"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
// A quoted name: 'My Clip 3.mp4' or “C:\Video\take.mov”.
const QUOTED_NAME = new RegExp(`([${QUOTES}])[^${QUOTES}\\n]{0,240}?\\.(${EXTENSIONS})(?=[${QUOTES}])`, 'gi');
// A quoted name without an extension right after the thing it names: clip 'Anna', Projekt „Hochzeit“.
const QUOTED_LABEL = new RegExp(
  `\\b(clips?|projects?|projekts?|compositions?|comps?|tracks?|files?|media|folders?|layers?|sequences?|markers?)(\\s*:?\\s*)([${QUOTES}])[^${QUOTES}\\n]{1,120}([${QUOTES}])`,
  'gi',
);
// The last path segment of a URL, unless it is one of the app's own assets.
const URL_NAME = new RegExp(`(https?:\\/\\/[^\\s'"\`<>]*?\\/)([^\\s/'"\`<>?#]+)\\.(${EXTENSIONS})\\b`, 'gi');
// An unquoted name with spaces right after a word that announces it: "decode clip My Clip 3.mp4".
const ANNOUNCED_NAME = new RegExp(
  `\\b(files?|clips?|media|videos?|audio|images?|projects?|sources?|assets?|tracks?|layers?)(\\s*[=:]?\\s+)[^\\n:;,()${QUOTES}<>|]{1,120}?\\.(${EXTENSIONS})\\b`,
  'gi',
);
// A path whose last segment has spaces: "Raw/Interview Anna 3.mp4". The separator bounds the name on the left.
const SPACED_PATH_NAME = new RegExp(
  `(?<![\\w<>/.:\\\\-])(?:[A-Za-z]:)?[\\\\/]?(?:[^\\s\\\\/${QUOTES}<>|*?:]+[\\\\/])+[^\\\\/\\n:;,()${QUOTES}<>|]{1,120}?\\.(${EXTENSIONS})\\b`,
  'gi',
);
// Any other file token, with an optional absolute or relative path in front of it.
const PATH_OR_NAME = new RegExp(
  `(?<![\\w<>/.:\\\\-])((?:[A-Za-z]:)?[\\\\/]?(?:[^\\s\\\\/${QUOTES}<>|*?:]+[\\\\/])+)?[^\\s\\\\/${QUOTES}<>|*?:]+\\.(${EXTENSIONS})\\b`,
  'gi',
);
const ABSOLUTE_PATH = /(?:\b[A-Za-z]:\\|file:\/\/\/|(?<![\w.])\/(?:home|Users|Volumes|media|mnt)\/)[^\s'"`<>|]*/g;

/** Masks file names (keeping the extension), paths and named JSON fields in one string. Idempotent. */
export function maskDiagnosticText(text: string): string {
  if (!text) return text;
  return text
    .replace(JSON_NAME_FIELD, (match, key: string) => (NAME_KEYS.has(key.toLowerCase()) ? `"${key}":"${MASKED_NAME}"` : match))
    .replace(QUOTED_NAME, (_match, quote: string, extension: string) => `${quote}${MASKED_FILE}.${extension}`)
    .replace(QUOTED_LABEL, (_match, word: string, gap: string, open: string, close: string) => `${word}${gap}${open}${MASKED_NAME}${close}`)
    .replace(URL_NAME, (match, prefix: string, _name: string, extension: string) => (
      /\/assets\//i.test(prefix) ? match : `${prefix}${MASKED_FILE}.${extension}`))
    .replace(ANNOUNCED_NAME, (_match, word: string, gap: string, extension: string) => `${word}${gap}${MASKED_FILE}.${extension}`)
    .replace(SPACED_PATH_NAME, (_match, extension: string) => `${MASKED_PATH}/${MASKED_FILE}.${extension}`)
    .replace(PATH_OR_NAME, (_match, path: string | undefined, extension: string) => (
      `${path ? `${MASKED_PATH}/` : ''}${MASKED_FILE}.${extension}`))
    .replace(ABSOLUTE_PATH, MASKED_PATH);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;
}

/** Masks every string in a JSON-like value and replaces the values of name and path fields. */
export function maskDiagnosticValue<T>(value: T, depth = 0): T {
  if (typeof value === 'string') return maskDiagnosticText(value) as T;
  if (depth > 8 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => maskDiagnosticValue(item, depth + 1)) as T;
  if (!isPlainRecord(value)) return value;
  const masked: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    masked[key] = typeof item === 'string' && NAME_KEYS.has(key.toLowerCase())
      ? MASKED_NAME
      : maskDiagnosticValue(item, depth + 1);
  }
  return masked as T;
}
