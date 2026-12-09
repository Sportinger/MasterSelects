/**
 * Supplies the names the editor knows to the error reporter, so they are replaced exactly before a report is
 * sent (diagnosticNameMask.ts): media files and their paths, folders, compositions, clips, tracks and the
 * project. The list is rebuilt only when one of those changes; reading it never throws and never waits.
 */
import { useMediaStore } from '../../stores/mediaStore';
import { useTimelineStore } from '../../stores/timeline';
import { setDiagnosticKnownNamesSupplier } from './diagnosticReporter';

/** Path parts that name the system, not the person's material; masking them would only blur messages. */
const SYSTEM_PATH_PART = /^(?:[A-Za-z]:|home|users?|volumes|media|mnt|documents|desktop|downloads|movies|videos|pictures|music)$/i;

type MediaState = ReturnType<typeof useMediaStore.getState>;
type TimelineState = ReturnType<typeof useTimelineStore.getState>;
type MediaNames = Pick<MediaState, 'files' | 'folders' | 'compositions' | 'currentProjectName'>;
type TimelineNames = Pick<TimelineState, 'clips' | 'tracks'>;

export function collectDiagnosticKnownNames(media: MediaNames, timeline: TimelineNames): string[] {
  const names: string[] = [media.currentProjectName];
  for (const file of media.files ?? []) {
    names.push(file.name);
    for (const path of [file.filePath, file.absolutePath, file.projectPath, file.sourceRelativePath]) {
      if (path) names.push(path, ...path.split(/[\\/]/).filter((part) => !SYSTEM_PATH_PART.test(part)));
    }
  }
  for (const folder of media.folders ?? []) names.push(folder.name);
  for (const composition of media.compositions ?? []) names.push(composition.name);
  for (const clip of timeline.clips ?? []) names.push(clip.name);
  for (const track of timeline.tracks ?? []) names.push(track.name);
  return names.filter((name): name is string => typeof name === 'string' && name.trim().length > 0);
}

let installed = false;

/** Follows the stores through subscriptions (current values first), so reading the names costs nothing. */
export function installDiagnosticKnownNames(): void {
  if (installed) return;
  installed = true;
  let media: MediaNames = { files: [], folders: [], compositions: [], currentProjectName: '' };
  let timeline: TimelineNames = { clips: [], tracks: [] };
  let cached: string[] | null = null;
  const sameParts = <T extends object>(a: T, b: T) => (Object.keys(a) as Array<keyof T>).every((key) => a[key] === b[key]);
  useMediaStore.subscribe(
    (state) => ({ files: state.files, folders: state.folders, compositions: state.compositions, currentProjectName: state.currentProjectName }),
    (next) => { media = next; cached = null; },
    { equalityFn: sameParts, fireImmediately: true },
  );
  useTimelineStore.subscribe(
    (state) => ({ clips: state.clips, tracks: state.tracks }),
    (next) => { timeline = next; cached = null; },
    { equalityFn: sameParts, fireImmediately: true },
  );
  setDiagnosticKnownNamesSupplier(() => {
    cached ??= collectDiagnosticKnownNames(media, timeline);
    return cached;
  });
}
