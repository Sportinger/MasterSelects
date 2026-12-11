// Docs picture: the preview's overlay menu in a 3D edit view, for docs/Features/Preview.md
// (assets/preview/overlay-menu.webp). Needs a running editor (Vite dev server, default
// http://localhost:5173): it makes a new project with a cube, a light and a camera, turns Edit on,
// right-clicks the overlay button and crops 874 x 540 px around it. The callouts in Preview.md are
// placed on that crop: keep its size and offset, or move them too.
//   node scripts/ui-shots/overlay-menu.mjs [--base http://localhost:5204] [--out <file.webp>]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchDocShotBrowser } from '../docShotBrowser.mjs';
import { encodeDocShotWebp } from '../docShotWebp.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const base = arg('--base', 'http://localhost:5173');
const out = path.resolve(repoRoot, arg('--out', 'docs/Features/assets/preview/overlay-menu.webp'));

// Window-less, muted Chrome on the real GPU (scripts/docShotBrowser.mjs).
const docBrowser = await launchDocShotBrowser({ name: 'overlay-menu', window: { width: 1600, height: 1100 } });
const { browser } = docBrowser;
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(`${base}/editor`);
  await page.getByRole('button', { name: /New project/ }).click({ timeout: 60000 });
  await page.locator('form input').first().fill('Overlay menu');
  await page.getByRole('button', { name: 'Continue' }).click();
  for (let i = 0; i < 20 && await page.locator('.editor-project-backdrop').count(); i += 1) await page.waitForTimeout(1000);
  // Without the local API the setup dialog can stay up; the editor behind it works.
  await page.addStyleTag({ content: '.editor-project-backdrop, .editor-project-dialog { display: none !important; }' });
  await page.getByRole('button', { name: 'End walkthrough' }).click({ timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await page.evaluate(async () => {
    const { useTimelineStore } = await import('/src/stores/timeline/index.ts');
    const store = () => useTimelineStore.getState();
    const cube = store().addMeshClip(store().addTrack('video'), 0, 'cube', 5);
    const light = store().addLightClip(store().addTrack('video'), 0, 5);
    store().updateClipTransform(light, { position: { x: 1, y: 0, z: 0 } });
    store().addCameraClip(store().addTrack('video'), 0, 5);
    store().setPlayheadPosition(1);
    store().selectClip(cube);
  });
  await page.getByRole('button', { name: 'Edit', exact: true }).last().click();
  await page.waitForTimeout(2000);
  const overlayButton = page.getByRole('button', { name: 'Hide overlays' }).first();
  await overlayButton.click({ button: 'right' });
  await page.locator('.preview-overlay-menu').waitFor();
  await page.waitForTimeout(500);
  const button = await overlayButton.boundingBox();
  const png = await page.screenshot({ clip: { x: button.x - 83, y: button.y - 8, width: 874, height: 540 } });
  const webp = await encodeDocShotWebp(page, png, { maxBytes: 80000, maxPixelWidth: 1600 });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, webp.buffer);
  console.log(`${path.relative(repoRoot, out)} ${webp.width}x${webp.height} ${webp.size} bytes`);
} finally {
  await docBrowser.close();
}
