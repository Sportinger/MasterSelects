struct MeshLight {
  positionKind: vec4f,
  colorIntensity: vec4f,
  directionDiameter: vec4f,
}

struct MeshUniforms {
  mvp: mat4x4f,
  world: mat4x4f,
  color: vec4f,
  shading: vec4f,
  uvTransform: vec4f,
  ambientColorIntensity: vec4f,
  lights: array<MeshLight, 4>,
  // Environment irradiance / π (environmentIrradiance.ts): [c0 rgb, 1 when present], linear term per channel.
  irradiance: array<vec4f, 4>,
  // Surface response (meshPass/uniforms.ts): eye xyz + 1 when the GGX highlight is on,
  // [roughness, metallic, emission from texture, -], emission rgb.
  eyeSpecular: vec4f,
  surface: vec4f,
  emission: vec4f,
}

struct VertexInput {
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
}

struct VertexOutput {
  @builtin(position) position: vec4f,
  @location(0) normalWorld: vec3f,
  @location(1) uv: vec2f,
  @location(2) worldPosition: vec3f,
}

/** A strand layer's deep opacity shadow; StrandShadowSample.wgsl is prepended by the pipeline. */
struct MeshStrandShadow {
  matrix: mat4x4f,
  params: vec4f, // x: index of the shadowing light among `lights` (-1: none), y: opacity layer spacing, w: strength
  range: vec4f,
}

@group(0) @binding(0) var<uniform> uniforms: MeshUniforms;
@group(0) @binding(1) var meshSampler: sampler;
@group(0) @binding(2) var baseColorTexture: texture_2d<f32>;
@group(1) @binding(0) var<uniform> strandShadow: MeshStrandShadow;
@group(1) @binding(1) var strandShadowDepth: texture_depth_2d;
@group(1) @binding(2) var strandShadowOpacity: texture_2d<f32>;
@group(1) @binding(3) var strandShadowSampler: sampler;

@vertex
fn vertexMain(input: VertexInput) -> VertexOutput {
  var output: VertexOutput;
  let worldPosition = uniforms.world * vec4f(input.position, 1.0);
  output.position = uniforms.mvp * vec4f(input.position, 1.0);
  output.normalWorld = normalize((uniforms.world * vec4f(input.normal, 0.0)).xyz);
  output.uv = input.uv;
  output.worldPosition = worldPosition.xyz;
  return output;
}

struct MeshSurfaceLook {
  diffuse: vec3f,
  f0: vec3f,
  alpha: f32,
  enabled: bool,
}

// Same response as the path tracer's surfaces (diffuse + GGX, base color, roughness, metallic):
// metals lose their diffuse part and tint the reflection; dielectrics reflect 4 %.
fn meshSurfaceLook(baseColor: vec3f) -> MeshSurfaceLook {
  let enabled = uniforms.eyeSpecular.w > 0.5;
  let metallic = select(0.0, uniforms.surface.y, enabled);
  let roughness = clamp(uniforms.surface.x, 0.0, 1.0);
  return MeshSurfaceLook(baseColor * (1.0 - metallic), mix(vec3f(0.04), baseColor, metallic), max(roughness * roughness, 0.002), enabled);
}

// GGX highlight for one light; radiance in the raster's diffuse units (no 1/π), so the factor π.
// `sourceSpread` widens the lobe by the light's angular radius (sphere-light roughness, Karis 2013):
// a mirror shows a light of diameter d as a disc, not as a single hot pixel.
fn meshSpecular(look: MeshSurfaceLook, normal: vec3f, toEye: vec3f, dirToLight: vec3f, sourceSpread: f32) -> vec3f {
  if (!look.enabled) {
    return vec3f(0.0);
  }
  let nDotL = max(dot(normal, dirToLight), 0.0);
  let nDotV = max(dot(normal, toEye), 1e-4);
  if (nDotL <= 0.0) {
    return vec3f(0.0);
  }
  let halfway = normalize(dirToLight + toEye);
  let nDotH = max(dot(normal, halfway), 0.0);
  let vDotH = max(dot(toEye, halfway), 0.0);
  let alpha = min(look.alpha + sourceSpread, 1.0);
  let a2 = alpha * alpha;
  let denom = nDotH * nDotH * (a2 - 1.0) + 1.0;
  let distribution = a2 / (3.14159265 * denom * denom);
  let k = alpha * 0.5;
  let geometry = (nDotL / (nDotL * (1.0 - k) + k)) * (nDotV / (nDotV * (1.0 - k) + k));
  let fresnel = look.f0 + (vec3f(1.0) - look.f0) * pow(1.0 - vDotH, 5.0);
  return fresnel * (distribution * geometry / (4.0 * nDotL * nDotV)) * nDotL * 3.14159265;
}

fn meshLitColor(color: vec4f, normal: vec3f, worldPosition: vec3f, textureColor: vec3f) -> vec4f {
  let emitted = uniforms.emission.rgb * mix(vec3f(1.0), textureColor, uniforms.surface.z);
  if (uniforms.shading.x > 0.5) {
    return vec4f(color.rgb + emitted, color.a);
  }

  let look = meshSurfaceLook(color.rgb);
  let toEye = normalize(uniforms.eyeSpecular.xyz - worldPosition);

  if (uniforms.shading.z < 0.5) {
    let lightDir = normalize(vec3f(1.0, 2.0, 3.0));
    let ambient = 0.6;
    let diffuse = max(dot(normal, lightDir), 0.0) * 0.4;
    let reflected = select(vec3f(0.0), look.f0 * ambient + meshSpecular(look, normal, toEye, lightDir, 0.0) * 0.4, look.enabled);
    let diffuseColor = select(color.rgb, look.diffuse, look.enabled);
    return vec4f(diffuseColor * (ambient + diffuse) + reflected + emitted, color.a);
  }

  var ambientLight = uniforms.ambientColorIntensity.rgb * uniforms.ambientColorIntensity.a;
  if (uniforms.irradiance[0].w > 0.5) {
    ambientLight += max(uniforms.irradiance[0].rgb + vec3f(dot(uniforms.irradiance[1].xyz, normal), dot(uniforms.irradiance[2].xyz, normal),
      dot(uniforms.irradiance[3].xyz, normal)), vec3f(0.0));
  }
  var lighting = ambientLight;
  var specular = select(vec3f(0.0), look.f0 * ambientLight, look.enabled);
  let lightCount = i32(uniforms.shading.y + 0.5);
  for (var i = 0; i < 4; i = i + 1) {
    if (i >= lightCount) {
      continue;
    }

    let light = uniforms.lights[i];
    let toLight = light.positionKind.xyz - worldPosition;
    let distanceToLight = max(length(toLight), 0.001);
    let dirToLight = toLight / distanceToLight;
    let diameter = max(light.directionDiameter.w, 0.001);
    var attenuation = 1.0 / (1.0 + pow(distanceToLight / diameter, 2.0));

    if (light.positionKind.w > 1.5) {
      let panelDirection = normalize(light.directionDiameter.xyz);
      attenuation = attenuation * max(dot(-dirToLight, panelDirection), 0.0);
    }

    if (f32(i) == strandShadow.params.x) {
      attenuation = attenuation * strandShadowTransmittance(worldPosition, strandShadow.matrix, strandShadow.params.y,
        strandShadow.params.w, strandShadow.range, 0.0, strandShadowDepth, strandShadowOpacity, strandShadowSampler);
    }

    let radiance = light.colorIntensity.rgb * light.colorIntensity.a * attenuation;
    let diffuse = max(dot(normal, dirToLight), 0.0);
    lighting = lighting + radiance * diffuse;
    let sourceSpread = 0.25 * diameter / distanceToLight;
    specular = specular + radiance * meshSpecular(look, normal, toEye, dirToLight, sourceSpread);
  }

  let diffuseColor = select(color.rgb, look.diffuse, look.enabled);
  return vec4f(diffuseColor * min(lighting, vec3f(8.0)) + min(specular, vec3f(8.0)) + emitted, color.a);
}

@fragment
fn fragmentMain(input: VertexOutput) -> @location(0) vec4f {
  let uv = input.uv * uniforms.uvTransform.xy + uniforms.uvTransform.zw;
  let sampledTextureColor = textureSample(baseColorTexture, meshSampler, uv);
  let textureColor = mix(vec4f(1.0), sampledTextureColor, uniforms.shading.w);
  return meshLitColor(uniforms.color * textureColor, normalize(input.normalWorld), input.worldPosition, sampledTextureColor.rgb);
}
