/**
 * Everything the preview draws over the picture, and in which preview mode it can appear.
 * The overlay menu (right-click on the overlay button) is built from this list, and the preview
 * asks for the same ids. An item is listed for a mode only when the preview can draw it there.
 */

import { msg } from '../i18n';

export const PREVIEW_OVERLAY_MODES = [
  { id: 'preview', label: msg('Preview (paused)') },
  { id: 'playback', label: msg('Playback') },
  { id: 'navigate', label: msg('Camera navigation') },
  { id: 'view3d', label: msg('3D edit view') },
  { id: 'edit', label: msg('Edit mode') },
  { id: 'mask', label: msg('Masks') },
  { id: 'text', label: msg('Text') },
] as const;

export type PreviewOverlayMode = typeof PREVIEW_OVERLAY_MODES[number]['id'];

export const PREVIEW_OVERLAY_SECTIONS = [
  { id: 'scene', label: msg('3D Scene') },
  { id: 'objects', label: msg('3D Objects') },
  { id: 'layers', label: msg('Layers') },
  { id: 'canvas', label: msg('Canvas') },
  { id: 'tools', label: msg('Tools') },
  { id: 'status', label: msg('Text & Status') },
] as const;

export type PreviewOverlaySectionId = typeof PREVIEW_OVERLAY_SECTIONS[number]['id'];

interface PreviewOverlayItemDefinition {
  section: PreviewOverlaySectionId;
  label: string;
  title: string;
  /** Modes that show the item by default. */
  on: readonly PreviewOverlayMode[];
  /** Modes that can show the item but start without it. */
  off: readonly PreviewOverlayMode[];
  /** Playback can show the item only while its settings also apply in Edit mode. */
  playbackNeedsEdit?: boolean;
}

const ALL: readonly PreviewOverlayMode[] = PREVIEW_OVERLAY_MODES.map((mode) => mode.id);
const except = (...modes: PreviewOverlayMode[]) => ALL.filter((mode) => !modes.includes(mode));
const NONE: readonly PreviewOverlayMode[] = [];

const define = <K extends string>(items: Record<K, PreviewOverlayItemDefinition>) => items;

const CATALOG = define({
  floorGrid: {
    section: 'scene', label: msg('Grid'), title: msg('World grid: the floor, or the plane of the Front and Side views'),
    on: ['view3d', 'edit', 'text'], off: ['preview', 'playback', 'navigate', 'mask'],
  },
  axisX: {
    section: 'scene', label: msg('X axis'), title: msg('World X axis (red)'),
    on: ['view3d', 'edit', 'text'], off: ['preview', 'playback', 'navigate', 'mask'],
  },
  axisY: {
    section: 'scene', label: msg('Y axis'), title: msg('World Y axis (green) in the grid of the Front and Side views'),
    on: ['view3d'], off: ['playback'], playbackNeedsEdit: true,
  },
  axisZ: {
    section: 'scene', label: msg('Z axis'), title: msg('World Z axis (blue)'),
    on: ['view3d', 'edit', 'text'], off: ['preview', 'playback', 'navigate', 'mask'],
  },
  uprightAxis: {
    section: 'scene', label: msg('Upright axis'), title: msg('Also draw the axis that stands upright on the grid'),
    on: NONE, off: ALL,
  },
  worldOrigin: {
    section: 'scene', label: msg('World origin'), title: msg('Mark the point 0, 0, 0'),
    on: NONE, off: ALL,
  },
  gizmo: {
    section: 'scene', label: msg('Gizmo'), title: msg('Move, Rotate and Scale handles of the selected 3D object'),
    on: except('playback'), off: ['playback'],
  },
  orbitTarget: {
    section: 'scene', label: msg('Orbit target'), title: msg('Ring around the object the camera orbits'),
    on: except('playback'), off: ['playback'],
  },
  models: {
    section: 'objects', label: msg('Models'), title: msg('Badges of 3D models'),
    on: except('playback'), off: ['playback'],
  },
  planes: {
    section: 'objects', label: msg('3D layers'), title: msg('Badges of pictures, video, text and other layers in 3D space'),
    on: except('playback'), off: ['playback'],
  },
  splats: {
    section: 'objects', label: msg('Splats'), title: msg('Badges of Gaussian splats'),
    on: except('playback'), off: ['playback'],
  },
  effectors: {
    section: 'objects', label: msg('Effectors'), title: msg('Badges of 3D effectors'),
    on: except('playback'), off: ['playback'],
  },
  nulls: {
    section: 'objects', label: msg('Nulls'), title: msg('Badges of null objects in 3D space'),
    on: except('playback'), off: ['playback'],
  },
  lights: {
    section: 'objects', label: msg('Lights'), title: msg('Badges of lights'),
    on: except('playback'), off: ['playback'],
  },
  lightShapes: {
    section: 'objects', label: msg('Light shapes'), title: msg('Size of point lights; size and direction of panel lights'),
    on: ['view3d'], off: except('view3d'),
  },
  cameras: {
    section: 'objects', label: msg('Camera'), title: msg('Body and badge of the scene camera'),
    on: ['view3d'], off: ['playback'], playbackNeedsEdit: true,
  },
  cameraFrustum: {
    section: 'objects', label: msg('Camera frustum'), title: msg('What the scene camera sees, as a cone'),
    on: ['view3d'], off: ['playback'], playbackNeedsEdit: true,
  },
  cameraDirection: {
    section: 'objects', label: msg('View direction'), title: msg('Line along which the scene camera looks'),
    on: ['view3d'], off: ['playback'], playbackNeedsEdit: true,
  },
  names: {
    section: 'objects', label: msg('Names'), title: msg('Clip name beside every 3D object'),
    on: NONE, off: ALL,
  },
  origins: {
    section: 'objects', label: msg('Origins'), title: msg('Dot at the exact origin of every 3D object, also where badges move apart'),
    on: NONE, off: ALL,
  },
  selectedFrame: {
    section: 'layers', label: msg('Selected frame'), title: msg('Frame around the selected layer'),
    on: ['edit', 'text'], off: ['playback'], playbackNeedsEdit: true,
  },
  layerHandles: {
    section: 'layers', label: msg('Scale handles'), title: msg('Scale handles of the selected layer; hidden handles cannot be grabbed'),
    on: ['edit', 'text'], off: ['playback'], playbackNeedsEdit: true,
  },
  layerCenter: {
    section: 'layers', label: msg('Center point'), title: msg('Cross in the center of the selected layer'),
    on: ['edit', 'text'], off: ['playback'], playbackNeedsEdit: true,
  },
  otherFrames: {
    section: 'layers', label: msg('Other frames'), title: msg('Dashed frames around the layers that are not selected'),
    on: ['edit', 'text'], off: ['playback'], playbackNeedsEdit: true,
  },
  layerNames: {
    section: 'layers', label: msg('Layer names'), title: msg('Name above every layer frame'),
    on: ['edit', 'text'], off: ['playback'], playbackNeedsEdit: true,
  },
  // A selected text clip is moved like any 2D clip, so its path shows in Text mode too (X27).
  motionPath: {
    section: 'layers', label: msg('Motion path'), title: msg('Path and position keyframes of the selected layer'),
    on: ['edit', 'text'], off: NONE,
  },
  motionPathHandles: {
    section: 'layers', label: msg('Path handles'), title: msg('Curve handles of the motion path'),
    on: ['edit', 'text'], off: NONE,
  },
  motionPathGhosts: {
    section: 'layers', label: msg('Path neighbors'), title: msg('Where the layer is one frame earlier and later'),
    on: ['edit', 'text'], off: NONE,
  },
  nullHandle: {
    section: 'layers', label: msg('Null handle'), title: msg('Handle of the selected Motion Null'),
    on: ['edit'], off: NONE,
  },
  rulers: {
    section: 'canvas', label: msg('Rulers & guides'), title: msg('Rulers and guide lines in this mode, while rulers are on for this preview'),
    on: except('view3d'), off: NONE,
  },
  transparency: {
    section: 'canvas', label: msg('Transparency grid'), title: msg('Checkerboard in this mode, while the transparency grid is on for this preview'),
    on: ALL, off: NONE,
  },
  actionSafe: {
    section: 'canvas', label: msg('Action safe'), title: msg('Frame at 93 % of the picture: keep important action inside'),
    on: NONE, off: except('view3d'),
  },
  titleSafe: {
    section: 'canvas', label: msg('Title safe'), title: msg('Frame at 90 % of the picture: keep text inside'),
    on: NONE, off: except('view3d'),
  },
  thirds: {
    section: 'canvas', label: msg('Thirds'), title: msg('Lines at one and two thirds of the picture'),
    on: NONE, off: except('view3d'),
  },
  centerCross: {
    section: 'canvas', label: msg('Center cross'), title: msg('Cross in the middle of the picture'),
    on: NONE, off: except('view3d'),
  },
  canvasBorder: {
    section: 'canvas', label: msg('Picture border'), title: msg('Line around the picture, so a black edge is visible'),
    on: NONE, off: except('view3d'),
  },
  maskOutlines: {
    section: 'tools', label: msg('Mask outlines'), title: msg('Outlines of masks; always visible while you draw one'),
    on: ['mask', 'playback'], off: NONE,
  },
  maskPoints: {
    section: 'tools', label: msg('Mask points'), title: msg('Points and handles of masks; always visible while you draw one'),
    on: ['mask', 'playback'], off: NONE,
  },
  colorWindows: {
    section: 'tools', label: msg('Color windows'), title: msg('Outline and handles of the color window'),
    on: except('mask'), off: NONE,
  },
  colorReference: {
    section: 'tools', label: msg('Color reference'), title: msg('Reference still and its wipe line'),
    on: ALL, off: NONE,
  },
  tracking: {
    section: 'tools', label: msg('Tracking'), title: msg('Tracked surface or object; always visible while you edit it'),
    on: ALL, off: NONE,
  },
  roto: {
    section: 'tools', label: msg('Roto selection'), title: msg('Colored roto mask and its points; clicks still select'),
    on: ALL, off: NONE,
  },
  sam2: {
    section: 'tools', label: msg('SAM 2 selection'), title: msg('Colored SAM 2 mask and its points; clicks still select'),
    on: ALL, off: NONE,
  },
  faces: {
    section: 'tools', label: msg('Faces'), title: msg('Frames of detected faces and the precise face net'),
    on: ALL, off: NONE,
  },
  flockGuides: {
    section: 'tools', label: msg('Flock guides'), title: msg('Handles that steer the selected flock'),
    on: except('mask'), off: NONE,
  },
  renderRegion: {
    section: 'tools', label: msg('Render region'), title: msg('Frame of the path tracer region; always visible while you draw it'),
    on: ALL, off: NONE,
  },
  infoText: {
    section: 'status', label: msg('Info text'), title: msg('Composition name, size, frame rate and timecode'),
    on: NONE, off: ALL,
  },
  hints: {
    section: 'status', label: msg('Key hints'), title: msg('Line with the mouse and key functions of the mode'),
    on: except('preview'), off: NONE,
  },
  stats: {
    section: 'status', label: msg('Statistics'), title: msg('Performance button at the top right'),
    on: ALL, off: NONE,
  },
  loading: {
    section: 'status', label: msg('Loading progress'), title: msg('Progress of playback, splats and 3D scenes; errors always show'),
    on: ALL, off: NONE,
  },
});

export type PreviewOverlayId = keyof typeof CATALOG;
export type PreviewOverlayFlags = Readonly<Record<PreviewOverlayId, boolean>>;
export interface PreviewOverlayItem extends PreviewOverlayItemDefinition { id: PreviewOverlayId }

export const PREVIEW_OVERLAY_ITEMS: readonly PreviewOverlayItem[] = (Object.keys(CATALOG) as PreviewOverlayId[])
  .map((id) => ({ id, ...(CATALOG[id] as PreviewOverlayItemDefinition) }));

/** Items drawn by the 3D scene overlay: without any of them it is not mounted. */
const SCENE_OVERLAY_IDS = PREVIEW_OVERLAY_ITEMS
  .filter((item) => item.section === 'scene' || item.section === 'objects')
  .map((item) => item.id)
  // The ring sits on a badge and draws nothing by itself.
  .filter((id) => id !== 'orbitTarget');

export function hasVisibleSceneOverlay(flags: PreviewOverlayFlags): boolean {
  return SCENE_OVERLAY_IDS.some((id) => flags[id]);
}

export function getPreviewOverlayItems(mode: PreviewOverlayMode, playbackInEdit: boolean): PreviewOverlayItem[] {
  return PREVIEW_OVERLAY_ITEMS.filter((item) => (
    (item.on.includes(mode) || item.off.includes(mode))
    && (mode !== 'playback' || !item.playbackNeedsEdit || playbackInEdit)
  ));
}

/** The user's choices that differ from the defaults, per mode. */
export type PreviewOverlayOverrides = Partial<Record<PreviewOverlayMode, Partial<Record<PreviewOverlayId, boolean>>>>;

export function resolvePreviewOverlayFlags(
  mode: PreviewOverlayMode,
  overrides: PreviewOverlayOverrides,
  enabled = true,
): PreviewOverlayFlags {
  const chosen = overrides[mode];
  return Object.fromEntries(PREVIEW_OVERLAY_ITEMS.map((item) => {
    const available = item.on.includes(mode) || item.off.includes(mode);
    return [item.id, enabled && available && (chosen?.[item.id] ?? item.on.includes(mode))];
  })) as Record<PreviewOverlayId, boolean>;
}

export interface PreviewOverlayModeInput {
  editCameraModeActive: boolean;
  editMode: boolean;
  isPlaying: boolean;
  maskPanelActive: boolean;
  playbackInEdit: boolean;
  sceneNavEnabled: boolean;
  textClipEditMode: boolean;
}

/** Which mode's overlay settings a preview uses right now. */
export function resolvePreviewOverlayMode(input: PreviewOverlayModeInput): PreviewOverlayMode {
  // Edit mode keeps its handles while playing, unless the playback settings are extended to it.
  if (input.isPlaying && (!input.editMode || input.playbackInEdit)) return 'playback';
  if (input.editCameraModeActive) return 'view3d';
  if (input.maskPanelActive) return 'mask';
  if (input.textClipEditMode) return 'text';
  if (input.editMode) return 'edit';
  return input.sceneNavEnabled ? 'navigate' : 'preview';
}
