// Track group (folder) tool definitions. Groups only organise the track list;
// render order stays the track order. Not in the kernel's pinned catalog yet
// (see KERNEL_PIN_PENDING_EDITOR_TOOL_NAMES).

import type { ToolDefinition } from '../types';

// Same keys as LabelColor (stores/mediaStore/types).
const TRACK_GROUP_LABEL_COLORS = [
  'none', 'red', 'yellow', 'blue', 'green', 'purple', 'orange', 'pink',
  'cyan', 'brown', 'lavender', 'peach', 'seafoam', 'fuchsia', 'tan', 'aqua',
] as const;

const GROUP_STATE_NOTE = 'getTimelineState lists groups under trackGroups and each grouped track carries trackGroupId (its innermost group).';

export const trackGroupToolDefinitions: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'createTrackGroup',
      description: `Group tracks into a collapsible folder in the track list, like After Effects folders or Ableton groups. The group sits where its first track was; its tracks become one contiguous block. Video and audio tracks cannot share a group. Groups can nest. ${GROUP_STATE_NOTE}`,
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Group name, e.g. "Lights". Default "Group N".' },
          trackIds: {
            type: 'array',
            items: { type: 'string' },
            description: 'Tracks to put into the group (all video or all audio/MIDI).',
          },
          groupIds: {
            type: 'array',
            items: { type: 'string' },
            description: 'Optional existing groups to nest inside the new group.',
          },
          parentGroupId: {
            type: ['string', 'null'],
            description: 'Group to create the new group in; null = top level. Default: the innermost group that already holds all items.',
          },
          collapsed: { type: 'boolean', description: 'Create it collapsed (default false).' },
          labelColor: {
            type: 'string',
            enum: [...TRACK_GROUP_LABEL_COLORS],
            description: 'Optional label colour.',
          },
        },
        required: ['trackIds'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'setTrackGroupCollapsed',
      description: 'Collapse a track group to a single header row (with a summary of its clips) or expand it again. Display only; collapsed tracks still render and play.',
      parameters: {
        type: 'object',
        properties: {
          groupId: { type: 'string', description: 'The track group ID' },
          collapsed: { type: 'boolean', description: 'true = collapse, false = expand' },
        },
        required: ['groupId', 'collapsed'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'moveTracksToGroup',
      description: 'Move tracks and/or whole groups into a group, or out of all groups to the top level (groupId null). Without beforeId/afterId they land at the end of the target group.',
      parameters: {
        type: 'object',
        properties: {
          groupId: { type: ['string', 'null'], description: 'Target group ID; null = top level of the section.' },
          trackIds: { type: 'array', items: { type: 'string' }, description: 'Tracks to move.' },
          groupIds: { type: 'array', items: { type: 'string' }, description: 'Groups to move (with everything inside).' },
          beforeId: { type: 'string', description: 'Optional track or group ID inside the target to place the items before.' },
          afterId: { type: 'string', description: 'Optional track or group ID inside the target to place the items after.' },
        },
        required: ['groupId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'ungroupTracks',
      description: 'With groupId: dissolve that group; its tracks and child groups move up one level and keep their order. With trackIds: take those tracks out of their group and place them right below it.',
      parameters: {
        type: 'object',
        properties: {
          groupId: { type: 'string', description: 'Group to dissolve.' },
          trackIds: { type: 'array', items: { type: 'string' }, description: 'Tracks to take out of their group.' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'renameTrackGroup',
      description: 'Rename a track group.',
      parameters: {
        type: 'object',
        properties: {
          groupId: { type: 'string', description: 'The track group ID' },
          name: { type: 'string', description: 'New group name' },
        },
        required: ['groupId', 'name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'setTrackGroupState',
      description: 'Set the switches of a track group. They combine with each track\'s own switches instead of overwriting them: hidden group hides its tracks, muted group mutes them, a soloed group counts as soloed, a locked group locks its tracks. Only given fields change.',
      parameters: {
        type: 'object',
        properties: {
          groupId: { type: 'string', description: 'The track group ID' },
          visible: { type: 'boolean', description: 'Video groups: false hides all tracks inside.' },
          muted: { type: 'boolean', description: 'Audio groups: true mutes all tracks inside.' },
          solo: { type: 'boolean', description: 'Solo the group.' },
          locked: { type: 'boolean', description: 'Lock all tracks inside against edits.' },
          freeRun: { type: 'boolean', description: 'Video groups: true loops the group\'s clips on the group\'s own clock over its content range, also while the timeline is paused (preview only; export stays on timeline time).' },
          labelColor: {
            type: 'string',
            enum: [...TRACK_GROUP_LABEL_COLORS],
            description: 'Label colour.',
          },
        },
        required: ['groupId'],
      },
    },
  },
];
