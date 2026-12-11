import type { Catalog } from '../catalog';
import type { LanguageId } from '../languages';

/** One chunk per language, loaded only when that language is chosen. English needs none. */
export const CATALOG_LOADERS: Partial<Record<LanguageId, () => Promise<{ default: Catalog }>>> = {
  de: () => import('./de'),
};
