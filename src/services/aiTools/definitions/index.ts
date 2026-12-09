// AI Tool Definitions - Combined export

import { timelineToolDefinitions } from './timeline';
import { clipToolDefinitions } from './clips';
import { trackToolDefinitions } from './tracks';
import { trackGroupToolDefinitions } from './trackGroups';
import { clipPropertyToolDefinitions } from './clipProperties';
import { livePitchToolDefinitions } from './livePitch';
import { analysisToolDefinitions } from './analysis';
import { previewToolDefinitions } from './preview';
import { mediaToolDefinitions } from './media';
import { batchToolDefinitions } from './batch';
import { youtubeToolDefinitions } from './youtube';
import { transformToolDefinitions } from './transform';
import { effectToolDefinitions } from './effects';
import { keyframeToolDefinitions } from './keyframes';
import { textToolDefinitions } from './text';
import { captionToolDefinitions } from './captions';
import { motionDesignToolDefinitions } from './motionDesign';
import { flockToolDefinitions } from './flock';
import { playbackToolDefinitions } from './playback';
import { transitionToolDefinitions } from './transitions';
import { maskToolDefinitions } from './masks';
import { statsToolDefinitions } from './stats';
import { nodeWorkspaceToolDefinitions } from './nodeWorkspace';
import { nodeCatalogToolDefinitions } from './nodeCatalog';
import { operatorGraphToolDefinitions } from './operatorGraph';
import { workerFirstToolDefinitions } from './workerFirst';
import { workerFirstRuntimeToolDefinitions } from './workerFirstRuntime';
import { storyboardToolDefinitions } from './storyboard';
import { documentToolDefinitions } from './documents';
import { compositionRuleToolDefinitions } from './compositionRules';
import { multicamToolDefinitions } from './multicam';
import { rigToolDefinitions } from './rig';
import { streamToolDefinitions } from './streams';

// Combined tool definitions array (OpenAI function calling format)
export const AI_TOOLS = [
  ...timelineToolDefinitions,
  ...clipToolDefinitions,
  ...trackToolDefinitions,
  ...trackGroupToolDefinitions,
  ...clipPropertyToolDefinitions,
  ...previewToolDefinitions,
  ...analysisToolDefinitions,
  ...mediaToolDefinitions,
  ...batchToolDefinitions,
  ...youtubeToolDefinitions,
  ...transformToolDefinitions,
  ...effectToolDefinitions,
  ...keyframeToolDefinitions,
  ...textToolDefinitions,
  ...captionToolDefinitions,
  ...motionDesignToolDefinitions,
  ...playbackToolDefinitions,
  ...transitionToolDefinitions,
  ...maskToolDefinitions,
  ...flockToolDefinitions,
  ...statsToolDefinitions,
  ...workerFirstToolDefinitions,
  ...workerFirstRuntimeToolDefinitions,
  ...nodeWorkspaceToolDefinitions,
  ...nodeCatalogToolDefinitions,
  ...operatorGraphToolDefinitions,
  ...storyboardToolDefinitions,
  ...documentToolDefinitions,
  ...compositionRuleToolDefinitions,
  ...multicamToolDefinitions,
  ...rigToolDefinitions,
  ...streamToolDefinitions,
  ...livePitchToolDefinitions,
];

// Re-export individual definition sets for selective use
export {
  timelineToolDefinitions,
  clipToolDefinitions,
  trackToolDefinitions,
  trackGroupToolDefinitions,
  clipPropertyToolDefinitions,
  analysisToolDefinitions,
  previewToolDefinitions,
  mediaToolDefinitions,
  batchToolDefinitions,
  youtubeToolDefinitions,
  transformToolDefinitions,
  effectToolDefinitions,
  keyframeToolDefinitions,
  textToolDefinitions,
  captionToolDefinitions,
  motionDesignToolDefinitions,
  flockToolDefinitions,
  playbackToolDefinitions,
  transitionToolDefinitions,
  maskToolDefinitions,
  statsToolDefinitions,
  workerFirstToolDefinitions,
  workerFirstRuntimeToolDefinitions,
  nodeWorkspaceToolDefinitions,
  nodeCatalogToolDefinitions,
  operatorGraphToolDefinitions,
  storyboardToolDefinitions,
  documentToolDefinitions,
  compositionRuleToolDefinitions,
  multicamToolDefinitions,
  livePitchToolDefinitions,
};
