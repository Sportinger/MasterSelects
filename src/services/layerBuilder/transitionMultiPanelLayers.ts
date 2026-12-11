import type { Layer } from '../../types';
import type { TransitionPrimitive } from '../../transitions';
import {
  createTransitionMultiPanelPlan,
  getMagneticPoint,
  hash01,
  type TransitionMultiPanelCellPlan,
} from './transitionMultiPanelPlan';

type MultiPanelPrimitive = Extract<TransitionPrimitive, { kind: 'multi-panel' }>;

export interface CreateTransitionMultiPanelLayersInput {
  baseLayer: Layer;
  primitive: MultiPanelPrimitive;
  progress: number;
  seed: number;
}

export interface TransitionMultiPanelLayerState extends Layer {
  panel: TransitionMultiPanelCellPlan;
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

function panelCenter(panel: TransitionMultiPanelCellPlan): { x: number; y: number } {
  return {
    x: panel.sourceRect.x + panel.sourceRect.width * 0.5,
    y: panel.sourceRect.y + panel.sourceRect.height * 0.5,
  };
}

function addRotationZ(rotation: Layer['rotation'], rotateZ: number): Layer['rotation'] {
  if (rotateZ === 0) return rotation;
  if (typeof rotation === 'number') return rotation + rotateZ;
  return {
    ...rotation,
    z: rotation.z + rotateZ,
  };
}

/**
 * Seed 0 keeps the fixed pattern (directions cycle along the diagonals); any
 * other seed gives each panel its own direction, so the Seed changes the look.
 */
function puzzleOffset(panel: TransitionMultiPanelCellPlan, seed: number): { x: number; y: number } {
  const travel = (1 - panel.progress) * 0.22;
  const direction = seed === 0
    ? (panel.row + panel.column) % 4
    : Math.min(3, Math.floor(hash01(seed, panel.index + 7919) * 4));
  if (direction === 0) return { x: -travel, y: 0 };
  if (direction === 1) return { x: travel, y: 0 };
  if (direction === 2) return { x: 0, y: -travel };
  return { x: 0, y: travel };
}

function magneticOffset(panel: TransitionMultiPanelCellPlan, seed: number): { x: number; y: number } {
  const center = panelCenter(panel);
  const point = getMagneticPoint(seed);
  const pull = (1 - panel.progress) * 0.45;
  return {
    x: (point.x - center.x) * pull,
    y: (point.y - center.y) * pull,
  };
}

function shatterOffset(panel: TransitionMultiPanelCellPlan): { x: number; y: number } {
  const center = panelCenter(panel);
  const push = panel.progress * 0.38;
  return {
    x: (center.x - 0.5) * push,
    y: (center.y - 0.5) * push,
  };
}

function panelMotion(
  primitive: MultiPanelPrimitive,
  panel: TransitionMultiPanelCellPlan,
  seed: number,
): { x: number; y: number; rotateZ: number; opacity: number } {
  if (primitive.motion === 'magnetic') {
    return {
      ...magneticOffset(panel, seed),
      rotateZ: 0,
      opacity: panel.progress,
    };
  }

  if (primitive.motion === 'shatter') {
    const direction = panel.index % 2 === 0 ? 1 : -1;
    return {
      ...shatterOffset(panel),
      rotateZ: direction * panel.progress * 0.28,
      opacity: 1 - panel.progress,
    };
  }

  const offset = puzzleOffset(panel, seed);
  return {
    ...offset,
    rotateZ: 0,
    opacity: panel.progress,
  };
}

function panelPositionValue(value: number, size: number): number {
  return value / Math.max(size, 0.0001);
}

export function createTransitionMultiPanelLayerStates({
  baseLayer,
  primitive,
  progress,
  seed,
}: CreateTransitionMultiPanelLayersInput): TransitionMultiPanelLayerState[] {
  const plannerSeed = Number.isFinite(seed)
    ? seed
    : primitive.seed ?? 0;
  const panelPlan = createTransitionMultiPanelPlan({
    rows: primitive.rows,
    columns: primitive.columns,
    progress: clamp01(progress),
    order: primitive.order,
    seed: plannerSeed,
    stagger: primitive.stagger,
  });

  return panelPlan
    .toSorted((a, b) => a.zIndex - b.zIndex || a.index - b.index)
    .map((panel): TransitionMultiPanelLayerState => {
      const motion = panelMotion(primitive, panel, plannerSeed);
      const opacity = baseLayer.opacity * clamp01(motion.opacity);
      const center = panelCenter(panel);
      const sourceRect = { ...panel.sourceRect };
      return {
        ...baseLayer,
        id: `${baseLayer.id}:${panel.id}`,
        name: `${baseLayer.name} ${panel.id}`,
        panel,
        opacity,
        sourceRect,
        position: {
          x: baseLayer.position.x + panelPositionValue(center.x - 0.5 + motion.x, sourceRect.width),
          y: baseLayer.position.y + panelPositionValue(center.y - 0.5 + motion.y, sourceRect.height),
          z: baseLayer.position.z + panel.zIndex * 0.0001,
        },
        scale: {
          ...baseLayer.scale,
          x: baseLayer.scale.x * sourceRect.width,
          y: baseLayer.scale.y * sourceRect.height,
        },
        rotation: addRotationZ(baseLayer.rotation, motion.rotateZ),
      };
    });
}

export function createTransitionMultiPanelLayers(input: CreateTransitionMultiPanelLayersInput): Layer[] {
  return createTransitionMultiPanelLayerStates(input)
    .filter((layer) => layer.opacity > 0.001);
}
