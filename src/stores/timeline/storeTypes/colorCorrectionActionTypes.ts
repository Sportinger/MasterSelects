import type {
  ColorCorrectionState,
  ColorNodeType,
  ColorParamValue,
  ColorViewMode,
} from '../../../types/colorCorrection';

/** Color correction (grade graph, versions, node scope) actions of the timeline store. */
export interface ColorCorrectionActions {
  ensureColorCorrection: (clipId: string) => void;
  removeColorCorrection: (clipId: string) => void;
  updateColorCorrection: (clipId: string, updater: (current: ColorCorrectionState) => ColorCorrectionState) => void;
  setColorCorrectionStackIndex: (clipId: string, stackIndex: number) => void;
  setColorCorrectionEnabled: (clipId: string, enabled: boolean) => void;
  setColorViewMode: (clipId: string, viewMode: ColorViewMode) => void;
  setColorNodeDisplayMode: (clipId: string, mode: NonNullable<ColorCorrectionState['ui']['nodeDisplayMode']>) => void;
  setColorWorkspaceViewport: (clipId: string, viewport: NonNullable<ColorCorrectionState['ui']['workspaceViewport']>) => void;
  initializeColorNodeGraphLayout: (clipId: string, width: number, height: number, force?: boolean) => void;
  selectColorNode: (clipId: string, nodeId: string | undefined) => void;
  addColorNode: (clipId: string, type?: ColorNodeType) => string;
  removeColorNode: (clipId: string, nodeId: string) => void;
  moveColorNode: (clipId: string, nodeId: string, position: { x: number; y: number }) => void;
  connectColorNodes: (
    clipId: string,
    fromNodeId: string,
    toNodeId: string,
    fromPort?: string,
    toPort?: string,
  ) => void;
  removeColorEdge: (clipId: string, edgeId: string) => void;
  updateColorNodeParam: (clipId: string, versionId: string, nodeId: string, paramName: string, value: ColorParamValue) => void;
  setColorNodeEnabled: (clipId: string, nodeId: string, enabled: boolean) => void;
  renameColorNode: (clipId: string, nodeId: string, name: string) => void;
  resetColorNode: (clipId: string, nodeId: string) => void;
  resetColorNodeStackLayers: (clipId: string) => void;
  resetColorCorrection: (clipId: string) => void;
  duplicateColorVersion: (clipId: string) => string;
  deleteColorVersion: (clipId: string, versionId: string) => void;
  setActiveColorVersion: (clipId: string, versionId: string) => void;
  renameColorVersion: (clipId: string, versionId: string, name: string) => void;
  /** 'clip' keeps a node of a shared grade on this clip only; 'shared' gives it to every clip of the grade. */
  setColorNodeScope: (clipId: string, nodeId: string, scope: 'shared' | 'clip') => void;
}
