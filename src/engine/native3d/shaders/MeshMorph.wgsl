// 3D Morph (effects/geometry/meshMorph.ts): appended to MeshPass.wgsl, whose uniforms and lighting it uses.
struct MeshMorph {
  shape: vec4f,     // morph to target, target shape, mean radius, punch
  noise: vec4f,     // blob, detail, offset, largest radius
  spikes: vec4f,    // spikes, density, shatter, facets
  ripple: vec4f,    // ripple, count, phase, wire
  body: vec4f,      // stretch, twist, spin, edge light
  baseColor: vec4f, // rgb, color mix
  peakColor: vec4f, // rgb, glow
  camera: vec4f,    // world position
}
@group(0) @binding(3) var<uniform> morph: MeshMorph;

struct MorphVertexInput {
  @builtin(vertex_index) index: u32,
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) direction: vec4f, // smoothed push direction, piece seed
  @location(4) piece: vec4f,     // piece center, second piece seed
}

struct MorphVertexOutput {
  @builtin(position) position: vec4f,
  @location(0) normalWorld: vec3f,
  @location(1) uv: vec2f,
  @location(2) worldPosition: vec3f,
  @location(3) corner: vec3f,
  @location(4) heat: f32,
}

fn morphHash(p: vec3f) -> vec3f {
  var q = fract(p * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}

fn morphGradientNoise(p: vec3f) -> f32 {
  let cell = floor(p);
  let f = p - cell;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var corners: array<f32, 8>;
  for (var i = 0; i < 8; i++) {
    let o = vec3f(f32(i & 1), f32((i >> 1) & 1), f32((i >> 2) & 1));
    corners[i] = dot(morphHash(cell + o) * 2.0 - 1.0, f - o);
  }
  let x0 = mix(mix(corners[0], corners[1], u.x), mix(corners[2], corners[3], u.x), u.y);
  let x1 = mix(mix(corners[4], corners[5], u.x), mix(corners[6], corners[7], u.x), u.y);
  return mix(x0, x1, u.z);
}

/** 0..1, one sharp peak per cell point. */
fn morphSpikes(p: vec3f) -> f32 {
  let cell = floor(p);
  var nearest = 8.0;
  for (var z = -1; z <= 1; z++) {
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        let neighbour = cell + vec3f(f32(x), f32(y), f32(z));
        let d = neighbour + 0.15 + morphHash(neighbour + 17.0) * 0.7 - p;
        nearest = min(nearest, dot(d, d));
      }
    }
  }
  return pow(clamp(1.0 - sqrt(nearest) * 1.15, 0.0, 1.0), 2.2) * 1.6;
}

fn morphTargetRadius(d: vec3f) -> f32 {
  let a = abs(d);
  let largest = max(a.x, max(a.y, a.z));
  let target_shape = i32(morph.shape.y + 0.5);
  if (target_shape == 1) { return 0.8 / max(largest, 0.001); }
  if (target_shape == 2) { return 1.45 / max(a.x + a.y + a.z, 0.001); }
  if (target_shape == 3) { return 0.5 + 1.3 * pow(largest, 10.0); }
  return 1.0;
}

fn morphTurnY(p: vec3f, angle: f32) -> vec3f {
  let c = cos(angle);
  let s = sin(angle);
  return vec3f(p.x * c + p.z * s, p.y, p.z * c - p.x * s);
}

/** The morphed object-space position, and in w how far the surface is pushed out (0..1, for the colour). */
fn morphPoint(source: vec3f, direction: vec4f, piece: vec4f) -> vec4f {
  let radius = max(morph.shape.z, 0.0001);
  let reach = max(morph.noise.w, 0.0001);
  let outward = source / max(length(source), 0.0001);
  var p = mix(source, outward * radius * morphTargetRadius(outward), morph.shape.x);
  var push = mix(direction.xyz, outward, morph.shape.x);
  push = push / max(length(push), 0.0001);

  // Patterns follow the target shape, so a cube turned into a sphere gets round rings.
  let domain = p / reach;
  var height = 0.0;
  if (morph.noise.x > 0.0) {
    let q = domain * morph.noise.y + vec3f(0.0, 0.31, 1.0) * morph.noise.z;
    height += (morphGradientNoise(q) + 0.45 * morphGradientNoise(q * 2.1 + 9.7)) * 1.3 * morph.noise.x;
  }
  if (morph.spikes.x > 0.0) { height += morphSpikes(domain * morph.spikes.y + 5.3) * morph.spikes.x; }
  if (morph.ripple.x > 0.0) { height += sin(domain.y * morph.ripple.y * 3.14159265 - morph.ripple.z) * 0.35 * morph.ripple.x; }
  p += push * height * radius;

  if (morph.spikes.z > 0.0) {
    let away = piece.xyz / max(length(piece.xyz), 0.0001);
    let axis = normalize(vec3f(direction.w - 0.5, piece.w - 0.5, 0.35));
    let angle = morph.spikes.z * (piece.w * 2.0 - 1.0) * 3.0;
    let local = p - piece.xyz;
    let turned = local * cos(angle) + cross(axis, local) * sin(angle) + axis * dot(axis, local) * (1.0 - cos(angle));
    p = piece.xyz + turned + away * reach * morph.spikes.z * (0.5 + direction.w * 1.5);
  }

  let tall = 1.0 + morph.body.x;
  p = p * (1.0 + morph.shape.w) * vec3f(1.0 / sqrt(tall), tall, 1.0 / sqrt(tall));
  p = morphTurnY(p, morph.body.y * (p.y / reach) * 0.5 + morph.body.z);
  return vec4f(p, clamp(height * 1.6 + morph.spikes.z * 0.4 + morph.shape.w * 0.5, 0.0, 1.0));
}

@vertex
fn vertexMorph(input: MorphVertexInput) -> MorphVertexOutput {
  let point = morphPoint(input.position, input.direction, input.piece);
  let normal = input.normal / max(length(input.normal), 0.0001);
  let tangent = normalize(cross(select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(normal.y) > 0.9), normal));
  let bitangent = cross(normal, tangent);
  let delta = max(morph.noise.w, 0.0001) * 0.012;
  let alongT = morphPoint(input.position + tangent * delta, input.direction, input.piece).xyz - point.xyz;
  let alongB = morphPoint(input.position + bitangent * delta, input.direction, input.piece).xyz - point.xyz;
  var surface = cross(alongT, alongB);
  if (dot(surface, surface) < 1e-20) { surface = normal; }

  var output: MorphVertexOutput;
  output.position = uniforms.mvp * vec4f(point.xyz, 1.0);
  output.worldPosition = (uniforms.world * vec4f(point.xyz, 1.0)).xyz;
  output.normalWorld = normalize((uniforms.world * vec4f(normalize(surface), 0.0)).xyz);
  output.uv = input.uv;
  let corner = input.index % 3u;
  output.corner = vec3f(f32(corner == 0u), f32(corner == 1u), f32(corner == 2u));
  output.heat = point.w;
  return output;
}

@fragment
fn fragmentMorph(input: MorphVertexOutput) -> @location(0) vec4f {
  let uv = input.uv * uniforms.uvTransform.xy + uniforms.uvTransform.zw;
  let sampledTextureColor = textureSample(baseColorTexture, meshSampler, uv);
  let facet = cross(dpdx(input.worldPosition), dpdy(input.worldPosition));
  let width = fwidth(input.corner);

  let toCamera = normalize(morph.camera.xyz - input.worldPosition);
  var normal = normalize(input.normalWorld);
  // Pieces and open meshes show their back: light the side the camera sees.
  normal = select(normal, -normal, dot(normal, toCamera) < 0.0);
  if (morph.spikes.w > 0.0 && dot(facet, facet) > 0.0) {
    var flatNormal = normalize(facet);
    flatNormal = select(flatNormal, -flatNormal, dot(flatNormal, toCamera) < 0.0);
    normal = normalize(mix(normal, flatNormal, morph.spikes.w));
  }

  let own = uniforms.color * mix(vec4f(1.0), sampledTextureColor, uniforms.shading.w);
  let tint = mix(morph.baseColor.rgb, morph.peakColor.rgb, input.heat);
  let lit = meshLitColor(vec4f(mix(own.rgb, tint, morph.baseColor.w), own.a), normal, input.worldPosition, sampledTextureColor.rgb);

  // Lines about one pixel wide that thin out instead of filling small, far-away triangles.
  let fine = max(width, vec3f(0.00001));
  let half_line = min(fine * 0.7, vec3f(0.05));
  let edges = 1.0 - smoothstep(half_line, half_line + fine, input.corner);
  let line = max(edges.x, max(edges.y, edges.z)) * clamp(0.22 / max(fine.x, max(fine.y, fine.z)), 0.0, 1.0) * morph.ripple.w;
  let rim = pow(1.0 - max(dot(normal, toCamera), 0.0), 3.0) * morph.body.w;
  let glow = morph.peakColor.rgb * (morph.peakColor.w * (0.08 + 0.92 * input.heat) + rim);
  return vec4f(mix(lit.rgb + glow, morph.peakColor.rgb * (1.0 + morph.peakColor.w), line), lit.a);
}
