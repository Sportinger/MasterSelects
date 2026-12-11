// Every visible text of the Save permanently / Keep safe dialog: a plain
// headline, one "why" line, one obvious action, the rest one short line each.

import type { PermanentSaveDestination } from '../../../services/project/permanentSave/permanentSaveOptions';
import { t, plural } from '../../../i18n';

/** What the dialog is about right now; `safe` once nothing is at risk any more. */
export type SavePermanentlyVariant = 'temporary' | 'not-safe' | 'move' | 'safe';
export type ListedDestination = Exclude<PermanentSaveDestination, 'home-screen'>;
export type NoticeTone = 'success' | 'info' | 'warning';
export interface Notice { text: string; tone: NoticeTone }

export const HEADLINE: Record<SavePermanentlyVariant, string> = {
  temporary: t('This project is only temporary'),
  'not-safe': t('This project can get lost'),
  move: t('Some projects are still temporary'),
  safe: t('Your project is safe'),
};

export function whyLine(variant: SavePermanentlyVariant, safariTab: boolean): string | null {
  if (variant === 'temporary') return safariTab ? t('Safari can delete it when this tab closes.') : t('The browser can delete it when this window closes.');
  if (variant === 'not-safe') return t('Safari deletes website data after 7 days without a visit.');
  if (variant === 'move') return t('They are left from an earlier session and can be deleted.');
  return null;
}

/** The one recommended action when it is a single button (not the Home Screen steps). */
export const PRIMARY: Record<ListedDestination, { title: string; line: string }> = {
  folder: { title: t('Save to a folder'), line: t('Pick a folder. The project opens from there.') },
  browser: { title: t('Keep in this browser'), line: t('Moves it to permanent browser storage.') },
  archive: { title: t('Download project file'), line: t('Open it later via Open Project → Import.') },
};

/** The same destinations as secondary entries under "More options". */
export function secondaryOption(destination: ListedDestination, context: { safariTab: boolean; appleMobile: boolean }): { title: string; line: string } {
  if (destination === 'folder') return { title: t('Save to a folder'), line: t('The project opens from that folder.') };
  if (destination === 'browser') return {
    title: t('Keep in this browser'),
    line: context.safariTab ? t('Safari can still delete it after 7 days.') : t('Moves it to permanent browser storage.'),
  };
  return { title: t('Download a backup'), line: context.appleMobile ? t('One .msproj file in Files → Downloads.') : t('One .msproj file with the whole project.') };
}

const DECLINED_ADVICE: Partial<Record<PermanentSaveDestination, string>> = {
  'home-screen': t('use the Home Screen app'),
  folder: t('save to a folder'),
  archive: t('download a backup'),
};

export const MESSAGES = {
  folderSaved: (name: string, unsavedChanges?: string): Notice => unsavedChanges
    ? { text: t('Saved to the folder. The latest changes are still being saved there ({changes}); press Save if it does not finish.', { changes: unsavedChanges }), tone: 'warning' }
    : { text: t('Saved. "{name}" is safe in the chosen folder.', { name }), tone: 'success' },
  // Also when the folder was picked but saving there failed: the old project stays as it was.
  folderCancelled: { text: t('Not saved to a folder. Nothing was removed.'), tone: 'info' } as Notice,
  browserKeptInSafariTab: { text: t('Kept in this browser. Safari can still delete it: add the Home Screen app.'), tone: 'warning' } as Notice,
  browserSaved: (persisted: boolean): Notice => persisted
    ? { text: t('Saved. Your project is safe in this browser.'), tone: 'success' }
    // No backup advice: the dialog is in its safe state now and shows no backup button.
    : { text: t('Saved in this browser.'), tone: 'success' },
  archiveDownloaded: (file: string, appleMobile: boolean): Notice => ({
    text: appleMobile
      ? t('Downloaded "{file}" to Files → Downloads. Open it via Open Project → Import.', { file })
      : t('Downloaded "{file}". Open it via Open Project → Import.', { file }),
    tone: 'success',
  }),
  takeAlongDownloaded: (file: string, appleMobile: boolean): Notice => ({
    text: appleMobile
      ? t('Downloaded "{file}" to Files → Downloads. Now do step 2.', { file })
      : t('Downloaded "{file}". Now do step 2.', { file }),
    tone: 'success',
  }),
  othersMoved: (count: number): Notice => ({ text: plural(count, 'Moved {count} project. Open them via Open Project.', 'Moved {count} projects. Open them via Open Project.'), tone: 'success' }),
  persistGranted: { text: t('Done. The browser will keep MasterSelects data.'), tone: 'success' } as Notice,
  /** Advises only the destinations this dialog actually offers right now. */
  persistDeclined: (destinations: readonly PermanentSaveDestination[]): Notice => {
    const advice = destinations.flatMap(destination => DECLINED_ADVICE[destination] ?? []);
    // "a or b or c": each step joins one more choice, so a language can order the words its own way.
    const sentence = advice.length ? advice.reduce((first, second) => t('{first} or {second}', { first, second })) : '';
    return {
      text: sentence ? t('The browser said no. {advice}.', { advice: `${sentence[0].toUpperCase()}${sentence.slice(1)}` }) : t('The browser said no.'),
      tone: 'warning',
    };
  },
};
