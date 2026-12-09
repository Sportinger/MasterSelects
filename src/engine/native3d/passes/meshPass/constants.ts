export const MAX_MESH_LIGHTS = 4;
/**
 * Through the four lights (384 bytes), the environment irradiance (64 bytes), then the surface
 * response: eye position + specular flag, roughness/metallic/emission-from-texture, emission (48 bytes).
 */
export const MESH_UNIFORM_SIZE = 496;
export const DEFAULT_MESH_COLOR = [0.6667, 0.6667, 0.6667, 1] as const;
export const WIREFRAME_COLOR = [0.2667, 0.5333, 1, 1] as const;
