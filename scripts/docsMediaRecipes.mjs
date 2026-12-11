// Docs media recipes: every picture and clip under docs/Features/assets and the recipe that makes it.
// The recipes are the shot lists the docs tools already read, plus what scripts/effect-docs.mjs makes:
//
//   kind         recipe                                            made by
//   still        scripts/effect-lab-shots/<group>.json "pairs"     effect-lab.mjs --pairs <file> --only <names>
//   strip        scripts/effect-lab-shots/<group>.json "strips"    effect-lab.mjs --presets <file> --only <effect ids>
//   basic-still  the default still of an effect page (labPair)     effect-lab.mjs --pairs on a generated manifest
//   graph        scripts/effect-graph-shots/<group>.json "shots"   effect-graph-shot.mjs <shots>
//   editor       scripts/effect-editor-shots/<group>.json "shots"  effect-editor-shot.mjs <file> --only <names>
//   clip         scripts/doc-clips/<group>.json "clips"            doc-clip.mjs <file> --only <names> (mp4 + poster)
//   ui           scripts/ui-shots/<page>.json "shots"              ui-shot.mjs <file> --only <names> (editor pictures)
//   thumb        the gallery thumbnail cut from a still or poster  docShotThumb.mjs (effect-docs.mjs --thumbs);
//                (effectDocsCatalog.mjs thumbSource picks which)
//   screenshot   docs/Features/assets/docs-screenshot-manifest.json capture-feature-doc-screenshots.mjs --id=<id>
//
// The test tests/unit/docsMediaRecipes.test.ts fails when an asset has no recipe (unless HAND_MADE names
// it with a reason) or a recipe points to nothing: a missing file or an unknown effect id.
//
// A recipe that cannot be taken honestly yet (a product defect, a missing hook) carries "blocked": "<reason,
// one sentence>" and the page it is for ("page", on the entry or its list; "placeholder": words of that page's
// picture-pending comment pin the spot). The tools skip it with a line naming the reason (--include-blocked
// takes it anyway); the test needs no file for it, but a reason, the page and its picture-pending placeholder.
import fs from 'node:fs';
import path from 'node:path';
import { imageSize } from '../docs-site/scripts/lib/media.mjs';
import { docLogicalPath, docShotSettings, findMedia, REPO_ROOT } from './docShotSettings.mjs';
import { effectAssets, isBasicPage, labPair, labShot, thumbSource } from './effectDocsCatalog.mjs';
import { EFFECT_DOC_EXTRAS } from './effectDocsExtras.mjs';
import { fingerprintParts, recordFingerprints, recordIndex } from './docsMediaFingerprint.mjs';

export const ASSET_DIR = 'docs/Features/assets';
const FEATURES = 'docs/Features';
export const SHOT_LISTS = {
  lab: 'scripts/effect-lab-shots',
  graph: 'scripts/effect-graph-shots',
  editor: 'scripts/effect-editor-shots',
  clip: 'scripts/doc-clips',
  ui: 'scripts/ui-shots',
};
export const SCREENSHOT_MANIFEST = 'docs/Features/assets/docs-screenshot-manifest.json';
/** Order of a run: thumbnails are cut from the stills and posters made before them. */
export const KINDS = ['still', 'basic-still', 'strip', 'graph', 'editor', 'clip', 'ui', 'screenshot', 'thumb'];
const DEFAULT_OUT = {
  ui: `${ASSET_DIR}/ui`,
  graph: `${ASSET_DIR}/effects/graphs`,
  editor: `${ASSET_DIR}/effects/editor`,
  clip: `${ASSET_DIR}/clips`,
};

/** Assets made by hand (a path or a folder ending in /) and why; every other asset needs a recipe. */
export const HAND_MADE = [
  { path: `${ASSET_DIR}/nodes/`, reason: 'Nodes tab screenshots and loops of a test project with the shared Effect Lab footage, cropped and numbered by hand, and hand-drawn SVG diagrams; callouts are part of the picture because the README opens these pages on GitHub, which drops inline SVG' },
  { path: `${ASSET_DIR}/timeline/`, reason: 'Timeline screenshots and one pointer loop of a test project with the shared Effect Lab footage, cropped and numbered by hand, and hand-drawn SVG diagrams; callouts are part of the picture so that they also show on GitHub' },
  { path: `${ASSET_DIR}/workflows/`, reason: 'editor walkthrough screenshots of the guides, taken by hand; the ui-shot tooling will give them recipes' },
  { path: `${ASSET_DIR}/transitions/`, reason: 'Crossfade filmstrips composed by hand from editor frames' },
  { path: `${ASSET_DIR}/keyframes/real-editor-current.png`, reason: 'a screenshot of the editor with a real project, taken by hand' },
  { path: `${ASSET_DIR}/phone-editor/phone-editor-clip-selected.webp`, reason: 'the phone editor at /m in Pixel 7 emulation with a frame-code clip selected, captured from the phone Playwright journeys (tests/playwright/mobile); the ui-shot tooling will give it a shot-list recipe' },
  { path: `${ASSET_DIR}/ai/`, reason: 'Chat screen, AI Studio chat bar, clip menu with Transcribe and the Roto panel, screenshots of a test project with the shared Effect Lab footage and a generated beat, cropped and numbered by hand; callouts are part of the picture' },
  { path: `${ASSET_DIR}/audio/`, reason: 'Audio layout, clip audio effects, master settings and Audio Edits screenshots of a test project with the shared Effect Lab footage and a generated beat, cropped and numbered by hand; callouts are part of the picture' },
  { path: `${ASSET_DIR}/media/`, reason: 'Media panel screenshots of a test project with the shared Effect Lab footage (views, hover preview, Composition Settings), cropped and numbered by hand; callouts are part of the picture so that they also show on GitHub' },
  { path: `${ASSET_DIR}/3d/`, reason: '3D layout, Add Layer menu, camera and Gaussian splat screenshots of a test project with the shared Effect Lab pictures and a synthetic splat, cropped and numbered by hand' },
  { path: `${ASSET_DIR}/project/project-overview.webp`, reason: 'the project overview of a signed-in test account: seeded recent projects and a mocked /api/collab/projects answer (cloud, sharing and payment states no test server has), taken headless without GPU and numbered with docShotFigure; the ui-shot tooling needs a fetch stub in its init to give it a recipe' },
  { path: `${ASSET_DIR}/export/export-main.webp`, reason: 'the editor with the Export tab open on a test project with the shared Effect Lab footage, In/Out set, cropped and numbered by hand; callouts are part of the picture' },
  { path: `${ASSET_DIR}/export/bitrate.webp`, reason: 'compare pair: the same enlarged frame of two real WebCodecs H.264 exports of the Effect Lab harbor footage, 25 Mbps left and 1 Mbps right, frame with the largest difference' },
  { path: `${ASSET_DIR}/export/formats.svg`, reason: 'hand-drawn SVG diagram' },
  { path: `${ASSET_DIR}/export/stacked-alpha.svg`, reason: 'hand-drawn SVG diagram' },
  { path: `${ASSET_DIR}/export/export-panel.webp`, reason: 'the Export panel with numbered callouts, made by scripts/ui-shots/export-panel.mjs against a running editor (it prints the figure); the ui-shot tooling will give it a shot-list recipe' },
  { path: `${ASSET_DIR}/ui-panels/add-panel-menu.webp`, reason: 'a tab bar\'s + menu with Editing open, made by scripts/ui-shots/add-panel-menu.mjs against a running editor; the ui-shot tooling will give it a shot-list recipe' },
  { path: `${ASSET_DIR}/ui-panels/editor-window.webp`, reason: 'the whole editor in the Video layout with a test project of the shared Effect Lab pictures, numbered by hand' },
  { path: `${ASSET_DIR}/ui-panels/properties-transform.webp`, reason: 'the Properties Transform tab of a picture clip from the same test project, cut in two halves and numbered by hand' },
  { path: `${ASSET_DIR}/preview/preview-main.webp`, reason: 'the Preview of a test project with the shared Effect Lab footage and a title, cropped and numbered by hand; callouts are part of the picture' },
  { path: `${ASSET_DIR}/preview/preview-edit.webp`, reason: 'the Preview in Edit mode with a selected layer, rulers and a guide, from the same test project, numbered by hand' },
  { path: `${ASSET_DIR}/preview/multi-preview.webp`, reason: 'Multi Preview with a composition of four layers chosen as source, from the same test project, numbered by hand' },
  { path: `${ASSET_DIR}/preview/transport.webp`, reason: 'the playback buttons below the Preview, cropped from the same test project and numbered by hand' },
  { path: `${ASSET_DIR}/preview/overlay-menu.webp`, reason: 'the preview\'s overlay menu open in a 3D edit view, remade by scripts/ui-shots/overlay-menu.mjs against a running editor; the ui-shot tooling will give it a shot-list recipe' },
  { path: `${ASSET_DIR}/keyframes/graph-mode.webp`, reason: 'the timeline in Graph mode, made by scripts/ui-shots/keyframes-graph.mjs against a running editor (a solid with Bezier keys set through the timeline store); the ui-shot tooling will give it a shot-list recipe' },
  { path: `${ASSET_DIR}/keyframes/keyframes-main.webp`, reason: 'the editor with a keyed picture-in-picture over the shared Effect Lab harbour picture, the expanded track and the clip hovered, numbered by hand' },
  { path: `${ASSET_DIR}/app-updates/update-glow.webp`, reason: 'the glowing MasterSelects brand at the bottom left, captured from the app-update journey (tests/playwright/platform/app-update.spec.ts) with a routed newer build-info.json; the ui-shot tooling will give it a shot-list recipe' },
  { path: `${ASSET_DIR}/effects/graphs/glitch-stages.svg`, reason: 'a stage diagram of Glitch drawn by hand as SVG' },
  { path: `${ASSET_DIR}/effects/graphs/flocking.webp`, reason: 'the Free Swarm\'s Flock group in the Nodes tab (a clip node graph, which effect-graph-shot cannot show), taken by hand with Expand all; its callouts are placed by hand' },
  { path: `${ASSET_DIR}/effects/graphs/stick-figure-walk.webp`, reason: 'the Rig nodes after Walk live in the clip\'s node graph, which effect-graph-shot cannot show: a review-folder script (review/GEN1/stick/r1/nodes.mjs: a black clip, Walk, Previews off, Avoid on, Source and Target dragged below, canvas cropped to Gait Cycle and Stick Figure) made it' },
  { path: `${ASSET_DIR}/effects/stick-figure.webp`, reason: 'the default figure alone on black, crop [504, 252, 960, 540] of the Effect Lab --variants-file render with --inset 0.001 that also made the preset strip (scripts/effect-lab-shots/presets.json: --pairs and --presets do not read inset yet)' },
  // Slit Scan's presets live in its own Preset row (SLIT_SCAN_LOOKS in src/effects/time/slit-scan/looks.ts), not in the
  // definition, while the shared preset row would reset its other controls; doc-clip reads definition presets only.
  ...['mp4', 'webp'].map((extension) => ({ path: `${ASSET_DIR}/effects/clips/slit-scan-presets.${extension}`,
    reason: 'the Slit Scan presets grid, exported with doc-clip from SLIT_SCAN_LOOKS; a recipe once the presets can live in the definition' })),
  { path: `${ASSET_DIR}/effects/presets/guided-perspective.webp`, reason: 'Guided Perspective presets act on drawn guides, which effect-lab --presets cannot pass yet (base params per strip): rendered by hand from scripts/effect-lab-shots/distort.json handMadeStrips' },
];
export const handMadeReason = (asset) => HAND_MADE.find((entry) => (entry.path.endsWith('/') ? asset.startsWith(entry.path) : asset === entry.path))?.reason;

/**
 * Pictures made before recipes were kept: custom pairs of hand-written effect pages, rendered from manifests
 * nobody committed. The lane that rewrites such a page shoots it again from a recipe in its shot list; the test
 * then only notes that the line here can go (no lane has to edit this list).
 */
const BEFORE_RECIPES = 'a custom pair from before recipes were kept: the page rewrite shoots it again from a shot list';
export const RECIPE_PENDING = {
  ...Object.fromEntries([
    'box-blur.webp',
    'contrast.webp',
    'exposure.webp',
    'grain.webp',
    'levels.webp',
    'motion-blur.webp',
    'radial-blur.webp',
    'saturation.webp',
    'scanlines.webp',
    'vibrance.webp',
    'zoom-blur.webp',
  ].map((asset) => [`${ASSET_DIR}/effects/${asset}`, BEFORE_RECIPES])),
};

const posix = (file) => file.split(path.sep).join('/');
const repoPath = (file, root) => posix(path.relative(root, path.resolve(root, file)));
const readJson = (root, file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const listJson = (root, dir) => (fs.existsSync(path.join(root, dir))
  // A dot file is a tool's scratch list (.live-probe-tmp.json), not a recipe.
  ? fs.readdirSync(path.join(root, dir)).filter((name) => name.endsWith('.json') && !name.startsWith('.')).toSorted().map((name) => `${dir}/${name}`) : []);
const groupOf = (file) => path.basename(file, '.json');
const image = (name, settings) => path.resolve(REPO_ROOT, settings.imageDir, name.endsWith('.jpg') ? name : `${name}.jpg`);

/** Effect ids of the picker groups (src/effects/effectCatalogGroups.ts), read once per root. */
const groupIds = new Map();
function knownEffectIds(root) {
  if (!groupIds.has(root)) {
    const file = path.join(root, 'src/effects/effectCatalogGroups.ts');
    const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    groupIds.set(root, new Set([...text.matchAll(/effects:\s*\[([^\]]*)\]/gu)].flatMap((match) => [...match[1].matchAll(/'([a-z0-9-]+)'/gu)].map((id) => id[1]))));
  }
  return groupIds.get(root);
}

/** Effects an operation clip adds through the picker (a typed effect id, "type": "glitch"): its pictures depend on their code too. */
const addedEffects = (clip, root) => (clip.kind === 'operation'
  ? (clip.steps ?? []).map((step) => step.type).filter((typed) => typeof typed === 'string' && knownEffectIds(root).has(typed.trim().toLowerCase()))
    .map((typed) => typed.trim().toLowerCase())
  : []);

/** Effects a recipe adds in its own tool steps (`setup`, `then`, a variant's `setup`): its pictures depend on their code too. */
const setupEffects = (entry) => [...(entry.setup ?? []), ...(entry.then ?? []), ...(entry.variants ?? []).flatMap((variant) => variant.setup ?? [])]
  .filter((step) => step?.tool === 'addEffect').map((step) => step.args?.effectType).filter(Boolean);

/** The repository file a ui-shot entry writes: its `file`, else <list out>/<name>.webp. */
export const uiShotOutput = (list, shot) => shot.file ?? `${list.out ?? DEFAULT_OUT.ui}/${shot.name}.webp`;

/** Media a ui-shot entry reads: its `media` list and the files its steps place or import. */
export const uiShotMedia = (shot) => [...new Set([...(shot.media ?? []), ...(Array.isArray(shot.steps) ? shot.steps : []).flatMap((step) => [step.place, step.import, step.importLinked, step.dropFiles].flat().filter((name) => typeof name === 'string'))])];

/** `<effect>[?query][@name]` of a graph shot. */
export function parseGraphShot(spec) {
  const [target, name] = spec.split('@');
  const [effect] = target.split('?');
  return { effect, name: name || effect };
}

/** The recipes of one shot list (`kind`: lab, graph, editor, clip or ui). */
export function shotListRecipes(kind, file, { root = REPO_ROOT, settings = docShotSettings(), media } = {}) {
  const data = readJson(root, file);
  const group = groupOf(file);
  const recipe = (fields) => {
    const entry = fields.spec && typeof fields.spec === 'object' ? fields.spec : {};
    // "blocked" on the entry, or on the whole list (graph shots written as plain strings can only be blocked so).
    const reason = entry.blocked ?? data.blocked;
    const blocked = reason === undefined ? {} : { blocked: reason, page: entry.page ?? data.page, placeholder: entry.placeholder ?? data.placeholder };
    return { group, file, inputs: [], ...fields, ...blocked, id: `${fields.kind} ${file}#${fields.name}` };
  };
  if (kind === 'lab') {
    return [
      ...(data.pairs ?? []).map((entry) => recipe({ kind: 'still', name: entry.name, spec: entry,
        effects: [entry.left?.effect, entry.right?.effect].filter((effect) => effect && effect !== 'original'),
        outputs: [repoPath(entry.out, root)], inputs: [image(entry.image, settings)] })),
      ...(data.strips ?? []).map((entry) => recipe({ kind: 'strip', name: entry.effect, spec: entry, effects: [entry.effect],
        outputs: [repoPath(entry.out ?? `${FEATURES}/${effectAssets(entry.effect).presets}`, root)], inputs: [image(entry.image, settings)] })),
    ];
  }
  if (kind === 'graph') {
    return [
      ...(data.shots ?? []).map((spec) => {
        const { effect, name } = parseGraphShot(spec);
        return recipe({ kind: 'graph', name, spec, effects: [effect], outputs: [`${data.out ?? DEFAULT_OUT.graph}/${name}.webp`] });
      }),
      // Graph pictures from the real editor (a clip's Color Nodes or Flocking graph), made by effect-graph-shot.mjs too.
      ...(data.editor ?? []).map((entry) => recipe({ kind: 'graph', name: entry.name, spec: entry, theme: settings.theme,
        effects: setupEffects(entry), outputs: [`${data.out ?? DEFAULT_OUT.graph}/${entry.name}.webp`],
        inputs: (entry.sources ?? [entry.place]).filter(Boolean).map((name) => findMedia(name, { media }) ?? `missing:${name}`) })),
    ];
  }
  if (kind === 'editor') {
    return (data.shots ?? []).map((shot) => recipe({ kind: 'editor', name: shot.name, spec: shot, theme: shot.view === 'preview' ? undefined : settings.theme,
      effects: [shot.effect].filter(Boolean), outputs: [repoPath(shot.file ?? `${data.out ?? DEFAULT_OUT.editor}/${shot.name}.webp`, root)],
      inputs: [image(shot.image ?? 'harbor_town.jpg', settings)] }));
  }
  if (kind === 'ui') {
    return (data.shots ?? []).map((shot) => recipe({ kind: 'ui', name: shot.name, spec: shot, theme: settings.theme, effects: [],
      outputs: [repoPath(uiShotOutput(data, shot), root)], inputs: uiShotMedia(shot).map((name) => findMedia(name, { media }) ?? `missing:${name}`) }));
  }
  if (kind === 'clip') {
    const out = data.out ?? DEFAULT_OUT.clip;
    return (data.clips ?? []).map((clip) => {
      const source = clip.source ?? data.source;
      const sources = clip.sources ?? data.sources ?? (source ? [source] : []);
      // `at` (or an editor compare) makes a still instead of a clip.
      const still = clip.at !== undefined || clip.kind === 'editor-compare';
      return recipe({ kind: 'clip', name: clip.name, spec: { ...clip, source, out },
        theme: ['operation', 'editor-compare'].includes(clip.kind) ? settings.theme : undefined,
        effects: [...new Set([clip.effect, ...(clip.effects ?? []).map((extra) => extra.effect), ...addedEffects(clip, root), ...setupEffects(clip)].filter(Boolean))],
        outputs: still ? [`${out}/${clip.name}.webp`] : [`${out}/${clip.name}.mp4`, `${out}/${clip.name}.webp`],
        inputs: [...new Set([source, clip.place, ...sources].filter(Boolean))].map((name) => findMedia(name, { media }) ?? `missing:${name}`) });
    });
  }
  throw new Error(`Unknown shot list kind ${kind}`);
}

/** The default still of an effect page (effect-docs.mjs labPair), keeping the layout of an existing still. */
export function basicStillRecipe(effect, { size, settings = docShotSettings() } = {}) {
  const spec = labPair(effect, size);
  return { id: `basic-still scripts/effect-docs.mjs#${effect.id}`, kind: 'basic-still', file: 'scripts/effect-docs.mjs', group: effect.group,
    name: effect.id, spec, effects: [effect.id], outputs: [spec.out], inputs: [image(spec.image, settings)] };
}

/** Clip layouts that show the effect in their right half (original | effect). */
const HALF_LAYOUTS = new Set(['pair', 'compare', 'split']);

/**
 * A gallery thumbnail cut from `source` (asset path relative to docs/Features). The region is thumb.region of
 * effectDocsExtras.mjs, else the effect half of a still or of a two-part clip poster; a single picture (layout
 * "single": a generator's still, or a single-picture clip poster) is taken whole. A "detail" poster (whole frame
 * | enlargement) gives its left half: the whole frame reads as the effect, the enlargement as a blurred fragment.
 * `layout`: the layout of the clip whose poster is the source, or "single" / "still" for a still.
 */
export function thumbRecipe(id, { source, root = REPO_ROOT, layout }) {
  const extra = EFFECT_DOC_EXTRAS[id]?.thumb;
  const poster = source === effectAssets(id).poster;
  const whole = layout === 'single' || (poster && layout !== 'detail' && !HALF_LAYOUTS.has(layout));
  const region = extra?.region ?? (poster && layout === 'detail' ? [0, 0, 0.5, 1] : whole ? [0, 0, 1, 1] : undefined);
  // The effect half of a loop's poster (the dancer, head to feet) is fitted whole when it is narrow; a still is cropped.
  const fit = poster && !extra?.region && HALF_LAYOUTS.has(layout) ? 'whole' : undefined;
  return { id: `thumb scripts/effect-docs.mjs#${id}`, kind: 'thumb', file: 'scripts/effect-docs.mjs', group: 'thumbs', name: id,
    spec: { source, ...(region ? { region } : {}), ...(fit ? { fit } : {}) }, effects: [], outputs: [`${FEATURES}/${effectAssets(id).thumb}`],
    inputs: [path.join(root, FEATURES, source)] };
}

/** The layout of the clip that makes an effect's poster (assets/effects/clips/<id>.webp), from the shot lists. */
export function posterLayout(id, root = REPO_ROOT) {
  const poster = `${ASSET_DIR}/effects/clips/${id}.webp`;
  for (const file of listJson(root, SHOT_LISTS.clip)) {
    const data = readJson(root, file);
    const clip = (data.clips ?? []).find((entry) => `${data.out ?? DEFAULT_OUT.clip}/${entry.name}.webp` === poster);
    if (clip) return clip.layout ?? 'single';
  }
  return undefined;
}

/**
 * The thumbnail recipe of an effect, or undefined when it has nothing to cut from. `wholeStill`: the still is
 * one picture (a generator's basic still, labShot layout "single"), not original | effect.
 */
export function effectThumbRecipe(id, root = REPO_ROOT, { wholeStill = false } = {}) {
  const exists = (asset) => fs.existsSync(path.join(root, FEATURES, asset));
  const pageFile = path.join(root, FEATURES, 'effects', `${id}.md`);
  const page = fs.existsSync(pageFile) ? fs.readFileSync(pageFile, 'utf8') : undefined;
  const source = thumbSource(id, { exists, page, override: EFFECT_DOC_EXTRAS[id]?.thumb?.source });
  const layout = source === effectAssets(id).poster ? posterLayout(id, root) : wholeStill ? 'single' : 'still';
  return source ? thumbRecipe(id, { source, root, layout }) : undefined;
}

/** Pictures and clips under docs/Features/assets (manifests and notes left out), repository paths. */
export function assetFiles(root = REPO_ROOT) {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const file = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(file);
      else if (!/\.(json|md|txt)$/u.test(entry.name)) files.push(file);
    }
  };
  if (fs.existsSync(path.join(root, ASSET_DIR))) walk(ASSET_DIR);
  return files.toSorted();
}

/**
 * Every recipe. `snapshot` (snapshotRegistry of effectDocsCatalog.mjs) adds the basic stills and thumbnails
 * effect-docs.mjs makes; without it only the shot lists count.
 */
export function collectRecipes({ root = REPO_ROOT, snapshot, settings = docShotSettings(), media } = {}) {
  const recipes = [];
  for (const kind of Object.keys(SHOT_LISTS)) {
    for (const file of listJson(root, SHOT_LISTS[kind])) recipes.push(...shotListRecipes(kind, file, { root, settings, media }));
  }
  if (fs.existsSync(path.join(root, SCREENSHOT_MANIFEST))) {
    for (const shot of readJson(root, SCREENSHOT_MANIFEST).shots ?? []) {
      recipes.push({ id: `screenshot ${SCREENSHOT_MANIFEST}#${shot.id}`, kind: 'screenshot', file: SCREENSHOT_MANIFEST, group: 'screenshots',
        name: shot.id, spec: shot, effects: [], outputs: [shot.output], inputs: [] });
    }
  }
  if (!snapshot) return recipes;
  const claimed = new Set(recipes.flatMap((recipe) => recipe.outputs));
  const exists = (file) => fs.existsSync(path.join(root, file));
  for (const effect of snapshot.effects) {
    const assets = effectAssets(effect.id);
    const still = `${FEATURES}/${assets.still}`;
    // The still of a basic page is the default still effect-docs.mjs writes for it.
    if (exists(still) && !claimed.has(still) && hasBasicPage(root, effect.id)) {
      recipes.push(basicStillRecipe(effect, { size: imageSize(fs.readFileSync(path.join(root, still))), settings }));
      claimed.add(still);
    }
    const thumb = `${FEATURES}/${assets.thumb}`;
    const recipe = exists(thumb) && !claimed.has(thumb) ? effectThumbRecipe(effect.id, root, { wholeStill: labShot(effect).layout === 'single' }) : undefined;
    if (recipe) recipes.push(recipe);
  }
  return recipes;
}

/** Whether an effect page is still the basic page effect-docs.mjs writes. */
export const hasBasicPage = (root, id) => {
  const file = path.join(root, FEATURES, 'effects', `${id}.md`);
  return fs.existsSync(file) && isBasicPage(fs.readFileSync(file, 'utf8'));
};

/**
 * What is wrong between the assets and the recipes: assets without a recipe (and not HAND_MADE), recipes whose
 * output is missing or whose effect is not in the registry, and assets two recipes write.
 */
export function recipeProblems({ recipes, assets, effectIds, exists, readPage = (page) => readFeaturePage(page) }) {
  const problems = [];
  const writers = new Map();
  for (const recipe of recipes) for (const output of recipe.outputs) writers.set(output, [...writers.get(output) ?? [], recipe.id]);
  for (const asset of assets) {
    if (!writers.has(asset) && !handMadeReason(asset) && !RECIPE_PENDING[asset]) problems.push(`${asset} has no recipe: add it to a shot list (scripts/effect-lab-shots, effect-graph-shots, effect-editor-shots, doc-clips or ui-shots) or to HAND_MADE in scripts/docsMediaRecipes.mjs with a reason`);
  }
  for (const [output, ids] of writers) if (ids.length > 1) problems.push(`${output} is written by ${ids.length} recipes: ${ids.join(', ')}`);
  for (const recipe of recipes) {
    // A blocked recipe needs no file yet, but a reason and its page's placeholder.
    if (recipe.blocked !== undefined) problems.push(...blockedProblems(recipe, { exists, readPage }));
    else for (const output of recipe.outputs) if (!exists(output)) problems.push(`${recipe.id} points to ${output}, which does not exist: render it (node scripts/docs-media.mjs ${recipe.effects[0] ?? recipe.group}) or remove the recipe`);
    for (const id of recipe.effects) if (!effectIds.has(id)) problems.push(`${recipe.id} names effect "${id}", which the registry does not have`);
    problems.push(...missingMediaProblems(recipe, { exists }));
    if (recipe.kind === 'ui') problems.push(...uiShotProblems(recipe.spec).map((problem) => `${recipe.id}: ${problem}`));
  }
  return problems;
}

// What a ui-shot recipe may carry (ui-shot.mjs header). A typo or a wrong value is caught before any browser runs.
const UI_SHOT_FIELDS = new Set(['name', 'file', 'viewport', 'scale', 'project', 'projects', 'media', 'mediaMadeBy', 'loading', 'loadingTimeout',
  'chromeArgs', 'init', 'steps', 'crop', 'pad', 'gutter', 'marks', 'layout', 'park', 'settle', 'maxBytes', 'maxWidth', 'alt',
  'caption', 'classes', 'blocked', 'page', 'placeholder', 'note']);
const UI_MARK_FIELDS = new Set(['target', 'from', 'reach', 'label', 'nth']);
const MARK_SIDES = ['left', 'right', 'below', 'above'];
const LAYOUTS = ['full', 'float', 'detail'];

/** What is wrong with one ui-shot recipe: unknown fields, a mark side or layout that does not exist, malformed steps. */
/**
 * Media a recipe names but no media folder has. A shot may read files that are made on demand instead of kept in
 * the repository (large codec samples): it then names the script that makes them in "mediaMadeBy", and that
 * script must exist. Anything else is a recipe nobody else can run.
 */
export function missingMediaProblems(recipe, { exists }) {
  const missing = recipe.inputs.filter((input) => String(input).startsWith('missing:')).map((input) => String(input).slice(8));
  const maker = recipe.spec?.mediaMadeBy;
  if (maker !== undefined && !(typeof maker === 'string' && maker.trim() && exists(maker))) {
    return [`${recipe.id} names "mediaMadeBy": ${JSON.stringify(maker)}, which is not a script in the repository`];
  }
  if (maker !== undefined) return [];
  return missing.map((name) => `${recipe.id} reads ${name}, which no media folder has: keep it in a media folder, or name the script that makes it in "mediaMadeBy"`);
}

/** The made-on-demand media of a ui shot that is not there yet, with the command that makes it; [] when all is ready. */
export function unmadeMediaProblems(shot, { media } = {}) {
  if (!shot?.mediaMadeBy) return [];
  const missing = uiShotMedia(shot).filter((name) => !findMedia(name, { media }));
  return missing.length ? [`${shot.name}: ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} not made yet; run ${shot.mediaMadeBy} first (its header says how)`] : [];
}

export function uiShotProblems(shot) {
  const name = shot?.name ?? '(no name)';
  const problems = [];
  if (!shot || typeof shot !== 'object' || Array.isArray(shot)) return [`a ui shot must be an object, not ${JSON.stringify(shot)}`];
  if (typeof shot.name !== 'string' || !shot.name.trim()) problems.push('a ui shot has no "name"');
  for (const key of Object.keys(shot)) if (!UI_SHOT_FIELDS.has(key)) problems.push(`${name}: unknown field "${key}" (see the header of scripts/ui-shot.mjs)`);
  if (shot.layout !== undefined && !LAYOUTS.includes(shot.layout)) problems.push(`${name}: layout must be ${LAYOUTS.join(', ')}, not "${shot.layout}"`);
  if (shot.viewport !== undefined && !(Number(shot.viewport?.width) > 0 && Number(shot.viewport?.height) > 0)) problems.push(`${name}: viewport needs { "width", "height" } in CSS px`);
  if (shot.steps !== undefined) {
    if (!Array.isArray(shot.steps)) problems.push(`${name}: steps must be a list`);
    else shot.steps.forEach((step, index) => {
      if (!step || typeof step !== 'object' || Array.isArray(step)) problems.push(`${name}: step ${index + 1} must be an object like { "click": "…" }, not ${JSON.stringify(step)}`);
    });
  }
  if (shot.marks !== undefined && !Array.isArray(shot.marks)) problems.push(`${name}: marks must be a list`);
  for (const [index, mark] of (Array.isArray(shot.marks) ? shot.marks : []).entries()) {
    const where = `${name}: mark ${index + 1}`;
    if (typeof mark === 'string') continue;
    if (!mark || typeof mark !== 'object' || Array.isArray(mark)) { problems.push(`${where} must be a target or { target, from, label }`); continue; }
    if (typeof mark.target !== 'string' || !mark.target) problems.push(`${where} has no "target"`);
    for (const key of Object.keys(mark)) if (!UI_MARK_FIELDS.has(key)) problems.push(`${where}: unknown field "${key}" (target, from, reach, label, nth)`);
    if (mark.from !== undefined && !MARK_SIDES.includes(mark.from)) problems.push(`${where}: from must be ${MARK_SIDES.join(', ')} (or left out), not "${mark.from}"`);
    if (mark.reach !== undefined && !(Number(mark.reach) > 0)) problems.push(`${where}: reach must be a positive number of CSS px`);
    if (mark.nth !== undefined && !Number.isInteger(mark.nth)) problems.push(`${where}: nth must be a whole number`);
  }
  return problems;
}

/** The text of a docs page (a name under docs/Features, with or without .md), or undefined. */
export function readFeaturePage(page, root = REPO_ROOT) {
  const file = path.join(root, FEATURES, page.endsWith('.md') ? page : `${page}.md`);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
}

/**
 * What is wrong with a blocked recipe: no reason, no page, a page that no longer has a picture-pending placeholder
 * there (the picture was put in, or the placeholder removed), or a page that already shows the missing file.
 */
export function blockedProblems(recipe, { exists, readPage }) {
  const problems = [];
  const reason = typeof recipe.blocked === 'string' ? recipe.blocked.trim() : '';
  if (reason.length < 10) problems.push(`${recipe.id} is blocked without a reason: "blocked" needs one sentence saying why it cannot be taken yet`);
  if (!recipe.page) return [...problems, `${recipe.id} is blocked but names no page: add "page" (the docs page with its placeholder) to the entry or its list`];
  const text = readPage(recipe.page);
  if (text === undefined) return [...problems, `${recipe.id} is blocked for page ${recipe.page}, which does not exist under docs/Features`];
  const pending = [...text.matchAll(/<!--\s*picture pending:([\s\S]*?)-->/gu)].map((match) => match[1]);
  if (!pending.length) problems.push(`${recipe.id} is blocked, but ${recipe.page} has no picture-pending placeholder left: take the picture or remove "blocked"`);
  else if (recipe.placeholder && !pending.some((comment) => comment.includes(recipe.placeholder))) {
    problems.push(`${recipe.id} is blocked, but no picture-pending placeholder of ${recipe.page} contains "${recipe.placeholder}"`);
  }
  for (const output of recipe.outputs) {
    const shown = output.startsWith(`${FEATURES}/`) ? output.slice(FEATURES.length + 1) : output;
    if (!exists(output) && text.includes(shown)) problems.push(`${recipe.id} is blocked, but ${recipe.page} already shows ${shown}, which does not exist`);
  }
  return problems;
}

/** One line per blocked recipe: its id, what it would write and why it waits. */
export const blockedLines = (recipes) => recipes.filter((recipe) => recipe.blocked !== undefined)
  .map((recipe) => `blocked  ${recipe.id} → ${recipe.outputs.join(', ')}: ${recipe.blocked}`);

/**
 * The recipes for these effect ids, picker group ids or shot-list names (all when none) and kinds (all when none).
 * Returns { recipes, unknown: the ids that matched nothing }.
 */
export function selectRecipes(recipes, { ids = [], kinds = [], snapshot } = {}) {
  const pickerGroup = new Map((snapshot?.effects ?? []).map((effect) => [effect.id, effect.group]));
  const matches = (recipe, id) => recipe.effects.includes(id) || recipe.group === id || recipe.name === id
    || recipe.effects.some((effect) => pickerGroup.get(effect) === id)
    || (recipe.kind === 'thumb' && (recipe.name === id || pickerGroup.get(recipe.name) === id));
  const selected = recipes.filter((recipe) => (!kinds.length || kinds.includes(recipe.kind)) && (!ids.length || ids.some((id) => matches(recipe, id))));
  return { recipes: selected, unknown: ids.filter((id) => !recipes.some((recipe) => matches(recipe, id))) };
}

/**
 * Records the fingerprints of entries a shot script just rendered from a shot list (kind: lab, graph, editor
 * or clip). Shot files outside the recipe folders (a generated manifest) and scratch runs record nothing.
 * `written`: the file the script wrote for the entry; a recipe whose output it is not (an explicit --out to
 * another folder) is left alone, so the untouched asset in the repository keeps its fingerprint. `parts`:
 * the code and media the render was made from (fingerprintParts), when they are not today's.
 */
export function recordShotList(kind, shotFile, names, { root = REPO_ROOT, media, recipeKind, written, parts } = {}) {
  const file = repoPath(shotFile, root);
  if (!file.startsWith(`${SHOT_LISTS[kind]}/`)) return;
  const wanted = new Set(names);
  const writes = written === undefined ? undefined : posix(path.relative(root, docLogicalPath(path.resolve(written))));
  recordFingerprints(shotListRecipes(kind, file, { root, media })
    .filter((recipe) => wanted.has(recipe.name) && (!recipeKind || recipe.kind === recipeKind) && (writes === undefined || recipe.outputs.includes(writes))),
  { root, parts });
}

/** The code and media one shot-list entry is rendered from today (saved with kept exports for --reencode). */
export function shotListParts(kind, shotFile, name, { root = REPO_ROOT, media } = {}) {
  const file = repoPath(shotFile, root);
  const recipe = file.startsWith(`${SHOT_LISTS[kind]}/`) ? shotListRecipes(kind, file, { root, media }).find((entry) => entry.name === name) : undefined;
  return recipe ? fingerprintParts(recipe, { code: recordIndex(root) }) : undefined;
}
