import type { ToolDefinition } from '../types';
import { BLEND_MODES } from '../../../types/blendMode';

export const transformToolDefinitions: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'setTransform',
      description: 'Set transform properties of a clip: position, scale, rotation, opacity, blend mode. Only provided properties are changed, others remain unchanged. Supports 2D and 3D/camera transform fields.',
      parameters: {
        type: 'object',
        properties: {
          clipId: { type: 'string', description: 'The clip ID' },
          x: { type: 'number', description: 'Horizontal position. For 2D clips: centered composition pixels (0 = center). For effective-3D and camera clips: scene units.' },
          y: { type: 'number', description: 'Vertical position. For 2D clips: centered composition pixels (0 = center, negative = up). For effective-3D and camera clips: scene units.' },
          z: { type: 'number', description: 'Depth position. For 2D clips: centered composition pixels using the horizontal extent. For effective-3D and camera clips: scene units; for cameras this is orbit distance.' },
          scaleAll: { type: 'number', description: 'Uniform scale multiplier applied on top of axis scale (1 = 100%). For camera clips this is zoom.' },
          scaleX: { type: 'number', description: 'Horizontal scale (1 = 100%)' },
          scaleY: { type: 'number', description: 'Vertical scale (1 = 100%)' },
          scaleZ: { type: 'number', description: '3D scale Z or camera forward offset, depending on clip type.' },
          rotation: { type: 'number', description: 'Legacy alias for Z-axis rotation in degrees' },
          rotationX: { type: 'number', description: 'X-axis rotation in degrees. For camera clips this is pitch.' },
          rotationY: { type: 'number', description: 'Y-axis rotation in degrees. For camera clips this is yaw.' },
          rotationZ: { type: 'number', description: 'Z-axis rotation in degrees.' },
          opacity: { type: 'number', description: 'Opacity (0 = transparent, 1 = fully visible)' },
          blendMode: { type: 'string', enum: BLEND_MODES, description: 'Clip compositing blend mode.' },
          is3D: { type: 'boolean', description: 'Switch a video or image clip into the shared 3D scene as a textured plane (true) or back to 2D (false), like the Transform panel 3D toggle. Applied first; switching resets 3D-specific transform state and later fields use the new space.' },
        },
        required: ['clipId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'setClipSourceRect',
      description: 'Show only a region of a clip source. A 3D plane (setTransform is3D, also on composition clips) takes the region\'s size at the source pixel density (scale 1 = native pixels) and samples only that region, so several 3D planes can each show a different region of one composition, which renders once per frame for all of them. In 2D the region is stretched over the unchanged layer. Saved with the project and used by export. Read it back with getClipDetails.sourceRect.',
      parameters: {
        type: 'object',
        properties: {
          clipId: { type: 'string', description: 'The clip ID (video, image, text, solid or composition clip)' },
          sourceRect: {
            type: ['object', 'null'],
            description: 'Normalized region, origin top left: pixels divided by the source size (x = left / sourceWidth, width = regionWidth / sourceWidth). null or {x:0,y:0,width:1,height:1} clears it.',
            properties: {
              x: { type: 'number', minimum: 0, maximum: 1, description: 'Left edge, 0-1' },
              y: { type: 'number', minimum: 0, maximum: 1, description: 'Top edge, 0-1' },
              width: { type: 'number', minimum: 0.0001, maximum: 1, description: 'Width, 0-1; x + width <= 1' },
              height: { type: 'number', minimum: 0.0001, maximum: 1, description: 'Height, 0-1; y + height <= 1' },
            },
            required: ['x', 'y', 'width', 'height'],
          },
        },
        required: ['clipId', 'sourceRect'],
      },
    },
  },
];
