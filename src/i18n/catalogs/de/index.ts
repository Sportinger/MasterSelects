// The catalog of "de", one file per area of the interface. Written by `node scripts/i18n.mjs arrange`.
//
// This chunk is loaded while every module that uses `t()` waits for it (src/i18n/index.ts). It must not
// import anything from the app at run time, or the built bundle waits on itself and the page stays empty:
// types and the area files of this folder only.
import type { Catalog } from '../../catalog';
import { appTexts } from './app';
import { collabTexts } from './collab';
import { commonTexts } from './common';
import { documentsTexts } from './documents';
import { editorTexts } from './editor';
import { effectsTexts } from './effects';
import { exportTexts } from './export';
import { flashboardTexts } from './flashboard';
import { mediaTexts } from './media';
import { nodesTexts } from './nodes';
import { operatorsTexts } from './operators';
import { panelsTexts } from './panels';
import { phoneTexts } from './phone';
import { previewTexts } from './preview';
import { propertiesTexts } from './properties';
import { scanTexts } from './scan';
import { servicesTexts } from './services';
import { sharedTexts } from './shared';
import { storesTexts } from './stores';
import { timelineTexts } from './timeline';
import { websiteTexts } from './website';

const catalog: Catalog = { ...appTexts, ...collabTexts, ...commonTexts, ...documentsTexts, ...editorTexts, ...effectsTexts, ...exportTexts, ...flashboardTexts, ...mediaTexts, ...nodesTexts, ...operatorsTexts, ...panelsTexts, ...phoneTexts, ...previewTexts, ...propertiesTexts, ...scanTexts, ...servicesTexts, ...sharedTexts, ...storesTexts, ...timelineTexts, ...websiteTexts };
export default catalog;
