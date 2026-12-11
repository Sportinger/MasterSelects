// The catalog of "de", one file per area of the interface. Written by `node scripts/i18n.mjs arrange`.
//
// This chunk is loaded while every module that uses `t()` waits for it (src/i18n/index.ts). It must not
// import anything from the app at run time, or the built bundle waits on itself and the page stays empty:
// types and the area files of this folder only.
import type { Catalog } from '../../catalog';
import { common } from './common';
import { shared } from './shared';

const catalog: Catalog = { ...common, ...shared };
export default catalog;
