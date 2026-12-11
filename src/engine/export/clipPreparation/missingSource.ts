import { t } from '../../../i18n';
/** A clip restored from a project keeps no file, or an empty placeholder, until its source is connected again. */
export function missingSourceMessage(clipName: string): string {
  return t('The source file of clip "{clipName}" is missing or empty, so it cannot be exported in any mode. Reconnect or relink it in the Media panel, then export again.', { clipName });
}
