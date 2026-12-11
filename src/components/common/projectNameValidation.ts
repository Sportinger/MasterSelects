import { t } from '../../i18n';

const INVALID_PROJECT_NAME_CHARS = /[<>:"/\\|?*]/;
const RESERVED_WINDOWS_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;

export function validateProjectName(value: string): string | null {
  const name = value.trim();
  if (!name) return t('Enter a project name.');
  if (name.length > 120) return t('Use 120 characters or fewer.');
  if (INVALID_PROJECT_NAME_CHARS.test(name)) {
    return t('Project names cannot contain < > : " / \\ | ? or *.');
  }
  if (name === '.' || name === '..' || name.endsWith('.')) {
    return t('Project names cannot end with a period.');
  }
  if (RESERVED_WINDOWS_NAME.test(name)) {
    return t('Choose a different name. This name is reserved by the operating system.');
  }
  return null;
}
