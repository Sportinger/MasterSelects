// One property surface for every clip type: describeClip, setClipProperties, setKeyframes, createClip.
// Not in the kernel's pinned catalog yet (see KERNEL_PIN_PENDING_EDITOR_TOOL_NAMES).

import type { ToolDefinition } from '../types';

const PATH_NOTE = 'Paths and units come from describeClip, e.g. '
  + 'opacity, position.x, rotation.z, camera.fov, light.intensity, light.color, material.baseColor, solid.color, text.fontSize, effect.<effectId>.<param>.';

export const clipPropertyToolDefinitions: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'describeClip',
      description: `List every property of one clip, whatever its type: `
        + `path, group, value type, unit, range, enum values, current value, whether it is writable and animatable, and how many keyframes it has. `
        + `${PATH_NOTE}`,
      parameters: {
        type: 'object',
        properties: {
          clipId: { type: 'string', description: 'The clip ID.' },
          query: { type: 'string', description: 'Only properties whose path, label or alias contains this text.' },
          group: { type: 'string', description: 'Only one group, e.g. "Transform", "Light", "Material", "Text".' },
        },
        required: ['clipId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'setClipProperties',
      description: `Set several properties of one clip in one undo step. Every path and value is checked first: `
        + `an unknown path, a read-only property or a value outside its range fails the whole call and changes nothing. Colours are "#rrggbb". `
        + `If a property has keyframes, the result warns that they decide the value during playback. ${PATH_NOTE}`,
      parameters: {
        type: 'object',
        properties: {
          clipId: { type: 'string', description: 'The clip ID.' },
          values: {
            type: 'object',
            description: 'Property path -> value in the units describeClip names, e.g. { "opacity": 0.5, "position.x": 120, "light.color": "#ffcc88" }.',
            additionalProperties: true,
          },
        },
        required: ['clipId', 'values'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'setKeyframes',
      description: 'Replace the whole animation of one numeric property: its old keyframes go, the given ones come, in one undo step. '
        + 'Everything is checked before anything changes. keyframes: [] removes the animation. '
        + 'Times are seconds from the clip start; values use the units describeClip names.',
      parameters: {
        type: 'object',
        properties: {
          clipId: { type: 'string', description: 'The clip ID.' },
          property: { type: 'string', description: 'An animatable path from describeClip, e.g. position.x, light.intensity, camera.fov.' },
          keyframes: {
            type: 'array',
            description: 'Keyframes as { time, value, easing? } or [time, value, easing?]. Easing: '
              + 'linear, ease-in, ease-out, ease-in-out, hold, a motion curve (expo-out, back-out, …) or cubic-bezier(x1, y1, x2, y2); it shapes the segment to the next keyframe.',
            items: { type: ['object', 'array'] },
          },
        },
        required: ['clipId', 'property', 'keyframes'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'createClip',
      description: 'Create one clip of any kind and set its properties in one undo step: '
        + 'camera, light, model (a mesh primitive), shape, solid, text or video (a media pool file). '
        + 'If a property is refused, nothing stays on the timeline. Without trackId the first free unlocked video track is used, or a new one.',
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['camera', 'light', 'model', 'shape', 'solid', 'text', 'video'], description: 'Kind of clip.' },
          trackId: { type: 'string', description: 'Video track; it must be free for the clip range.' },
          startTime: { type: 'number', description: 'Timeline start in seconds (default: playhead).' },
          duration: { type: 'number', description: 'Seconds (default 5; video: the rest of the media from inPoint).' },
          name: { type: 'string', description: 'Clip name.' },
          properties: {
            type: 'object',
            description: 'Initial property values as in setClipProperties, e.g. { "light.intensity": 3, "position.z": 2 }.',
            additionalProperties: true,
          },
          text: { type: 'string', description: 'type text: the text.' },
          color: { type: 'string', description: 'type solid: fill as #rrggbb or #rrggbbaa.' },
          primitive: { type: 'string', enum: ['rectangle', 'ellipse', 'polygon', 'star', 'path'], description: 'type shape: the primitive (default rectangle).' },
          width: { type: 'number', description: 'type shape: width in pixels.' },
          height: { type: 'number', description: 'type shape: height in pixels.' },
          meshType: { type: 'string', enum: ['cube', 'sphere', 'plane', 'cylinder', 'torus', 'cone'], description: 'type model: the primitive (default cube).' },
          mediaFileId: { type: 'string', description: 'type video: media pool file ID (getMediaItems).' },
          inPoint: { type: 'number', description: 'type video: start inside the source in seconds (default 0).' },
        },
        required: ['type'],
      },
    },
  },
];
