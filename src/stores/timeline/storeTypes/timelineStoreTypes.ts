import type { AudioEditActions, StemSeparationActions } from './audioActionTypes';
import type { ClipboardActions, ClipboardState } from './clipboardTypes';
import type { ClipActions } from './clipActionTypes';
import type { FlockClipActions } from './flockClipActionTypes';
import type { MaskActions } from './maskActionTypes';
import type {
  PlaybackActions,
  TimelineEditOperationActions,
  TimelineToolActions,
} from './playbackActionTypes';
import type { TimelineState } from './timelineStateTypes';
import type { TrackActions } from './trackActionTypes';
import type { TrackGroupActions } from './trackGroupActionTypes';
import type {
  AIActionFeedbackActions,
  CompositionGraphActions,
  ExportActions,
  KeyframeActions,
  LayerActions,
  MarkerActions,
  NodeGraphActions,
  ProxyCacheActions,
  RamPreviewActions,
  RulerLaneActions,
  SelectionActions,
  TempoActions,
  TimelineUtils,
  TransitionActions,
  VideoBakeActions,
} from './utilityActionTypes';

export interface TimelineStore extends
  TimelineState,
  ClipboardState,
  TrackActions,
  TrackGroupActions,
  ClipActions,
  FlockClipActions,
  PlaybackActions,
  TimelineToolActions,
  TimelineEditOperationActions,
  AudioEditActions,
  StemSeparationActions,
  VideoBakeActions,
  RamPreviewActions,
  ProxyCacheActions,
  ExportActions,
  SelectionActions,
  KeyframeActions,
  LayerActions,
  MaskActions,
  MarkerActions,
  RulerLaneActions,
  TempoActions,
  TransitionActions,
  NodeGraphActions,
  CompositionGraphActions,
  ClipboardActions,
  AIActionFeedbackActions,
  TimelineUtils {}

export type SliceCreator<T> = (
  set: (partial: Partial<TimelineStore> | ((state: TimelineStore) => Partial<TimelineStore>)) => void,
  get: () => TimelineStore
) => T;
