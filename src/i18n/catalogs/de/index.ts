// German. One file per area of the interface; a text stands in one area only (`node scripts/i18n.mjs check`).
//
// This chunk is loaded while every module that uses `t()` waits for it (src/i18n/index.ts). It must not
// import anything from the app at run time, or the built bundle waits on itself and the page stays empty:
// types and the area files of this folder only.
import type { Catalog } from '../../catalog';
import { account } from './account';
import { common } from './common';
import { settings } from './settings';

const catalog: Catalog = { ...common, ...settings, ...account };
export default catalog;
