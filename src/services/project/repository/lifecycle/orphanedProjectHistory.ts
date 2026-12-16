import { msg } from '../../../../i18n/mark';

/**
 * A folder holding the saved history (`.masterselects/commits/`) of a project whose project.msrepo.json was
 * removed cannot take a new project: its first save would find that history as a foreign head.
 */
export const ORPHANED_PROJECT_HISTORY_MESSAGE = msg('This folder holds the saved history of another project whose project.msrepo.json is missing. Choose an empty folder for the new project.');
