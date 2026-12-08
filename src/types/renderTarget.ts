// Unified RenderTarget system types
// Every video destination is a RenderTarget with a source (what to show)
// and a destination (where to show it)

import type { SceneCameraConfig } from '../engine/scene/types';

// === Source Types ===

export type RenderSourceType = 'activeComp' | 'composition' | 'layer' | 'layer-index' | 'multicam-angle' | 'slot' | 'program';

export interface RenderSourceActiveComp { type: 'activeComp' }
export interface RenderSourceComposition { type: 'composition'; compositionId: string }
export interface RenderSourceLayer { type: 'layer'; compositionId: string; layerIds: string[] }
export interface RenderSourceLayerIndex { type: 'layer-index'; compositionId: string | null; layerIndex: number }
/** One camera of a multicam composition, live even where its track is cut out of the program. */
export interface RenderSourceMulticamAngle { type: 'multicam-angle'; compositionId: string; angleIndex: number }
export interface RenderSourceSlot { type: 'slot'; slotIndex: number }
export interface RenderSourceProgram { type: 'program' }  // main mix output

export type RenderSource =
  | RenderSourceActiveComp
  | RenderSourceComposition
  | RenderSourceLayer
  | RenderSourceLayerIndex
  | RenderSourceMulticamAngle
  | RenderSourceSlot
  | RenderSourceProgram;

// === Destination Types ===

export type RenderDestinationType = 'canvas' | 'window' | 'tab';

export interface RenderTargetViewportOverride {
  width: number;
  height: number;
  cameraOverride: SceneCameraConfig | null;
  /** Draw the 3D gizmo into this preview; without a value the shared preview setting applies. */
  sceneGizmoVisible?: boolean;
}

// === RenderTarget ===

export interface RenderTarget {
  id: string;
  name: string;
  source: RenderSource;
  destinationType: RenderDestinationType;
  enabled: boolean;
  showTransparencyGrid: boolean;
  // Runtime state (not serialized)
  canvas: HTMLCanvasElement | null;
  context: GPUCanvasContext | null;
  window: Window | null;
  isFullscreen: boolean;
  viewportOverride?: RenderTargetViewportOverride | null;
}
