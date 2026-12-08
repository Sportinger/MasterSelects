// Live projector light through baked light paths. Every photon knows its picture point and the light map
// texel it reaches; each frame the picture is splatted along those paths, and the result scales a clean
// white-light bake (live / white), so the fixed photon pattern cancels out. Units: lux and cd/m2.

struct Uniforms {
  mvp: mat4x4f,
  camera: vec4f,          // metres, model space; w: thickness exponent per cm
  projector: vec4f,       // lens; w: plane z
  rect: vec4f,            // x0, x1, y0, y1
  light: vec4f,           // brightness against the bake, gauze, plane lux, white splat flag
  tone: vec4f,            // exposure scale, contrast, opacity, tile count
  fit: vec4f,             // picture uv scale xy, offset zw
  atlas: vec4f,           // size xy, probe count, cell count
  cells: vec4f,           // grid xy, room light
  tiles: array<vec4f, 8>, // x, y, size, sigma
}
@group(0) @binding(0) var<uniform> u: Uniforms;

fn srgbToLinear(c: vec3f) -> vec3f {
  let x = max(c, vec3f(0.0));
  return select(pow((x + 0.055) / 1.055, vec3f(2.4)), x / 12.92, x <= vec3f(0.04045));
}
fn linearToSrgb(c: vec3f) -> vec3f {
  let x = max(c, vec3f(0.0));
  return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308));
}
fn rgb9e5(v: u32) -> vec3f {
  return vec3f(f32(v & 511u), f32((v >> 9u) & 511u), f32((v >> 18u) & 511u)) * exp2(f32(v >> 27u) - 24.0);
}

struct Screen { @builtin(position) position: vec4f, @location(0) uv: vec2f }
@vertex fn screenVertex(@builtin(vertex_index) i: u32) -> Screen {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Screen(vec4f(p * 2.0 - 1.0, 0.0, 1.0), vec2f(p.x, 1.0 - p.y));
}

// --- picture on the projector raster, linear light ---
@group(1) @binding(0) var source: texture_2d<f32>;
@group(1) @binding(1) var linearSampler: sampler;
@fragment fn rasterFragment(input: Screen) -> @location(0) vec4f {
  let uv = (input.uv - 0.5) * u.fit.xy + 0.5 + u.fit.zw;
  // Four taps: a large video shrunk onto the raster does not flicker.
  let dx = dpdx(uv) * 0.25; let dy = dpdy(uv) * 0.25;
  var sum = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    let c = textureSampleLevel(source, linearSampler, uv + dx * f32((i & 1) * 2 - 1) + dy * f32((i >> 1) * 2 - 1), 0.0);
    sum += srgbToLinear(c.rgb) * c.a;
  }
  let inside = all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0));
  return vec4f(select(vec3f(0.0), sum * 0.25, inside), 1.0);
}

// --- mean picture colour per region, and bounced light per probe ---
@group(1) @binding(0) var raster: texture_2d<f32>;
@group(1) @binding(1) var glassMask: texture_2d<f32>;
@group(1) @binding(2) var<storage, read_write> cellColors: array<vec4f>;
@group(1) @binding(3) var<storage, read> bounce: array<u32>;
@group(1) @binding(4) var<storage, read_write> probes: array<vec4f>;
@compute @workgroup_size(1) fn cellCompute(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2u(textureDimensions(raster)); let grid = vec2u(u.cells.xy);
  let cell = vec2u(id.x % grid.x, id.x / grid.x);
  let low = cell * size / grid; let high = (cell + 1u) * size / grid;
  var sum = vec4f(0.0);
  for (var y = low.y + 1u; y < high.y; y += 4u) { for (var x = low.x + 1u; x < high.x; x += 4u) {
    let lit = textureLoad(glassMask, vec2u(x, y) / 2u, 0).r;
    sum += vec4f(textureLoad(raster, vec2u(x, y), 0).rgb, 1.0) * lit;
  } }
  cellColors[id.x] = vec4f(sum.rgb / max(sum.a, 1.0), sum.a);
}
@compute @workgroup_size(64) fn probeCompute(@builtin(global_invocation_id) id: vec3u) {
  let probe = id.x + id.y * 4194240u;
  if (probe >= u32(u.atlas.z)) { return; }
  let cells = u32(u.atlas.w); let open = 1.0 - u.light.y; var sum = vec3f(0.0); var room = vec3f(0.0);
  for (var c = 0u; c < cells; c++) {
    let at = probe * cells * 3u + c;
    sum += cellColors[c].rgb * (rgb9e5(bounce[at]) * open + rgb9e5(bounce[at + cells]) * open * open + rgb9e5(bounce[at + cells * 2u]) * u.light.y);
    room += rgb9e5(bounce[at]) + rgb9e5(bounce[at + cells]) + rgb9e5(bounce[at + cells * 2u]);
  }
  // Room light: the bounced light of a white picture, without the colour of the glass. Soft, with real occlusion.
  probes[probe] = vec4f(sum * u.light.x + dot(room, vec3f(0.2126, 0.7152, 0.0722)) * u.cells.z, 1.0);
}

// --- photon splat into the light map ---
struct Splat { @builtin(position) position: vec4f, @location(0) @interpolate(flat) color: vec3f }
@vertex fn splatVertex(@location(0) point: vec2f, @location(1) texel: vec2u, @location(2) weight: u32) -> Splat {
  let size = vec2f(textureDimensions(raster));
  let picture = textureLoad(raster, vec2u(min(point * size, size - 1.0)), 0).rgb;
  let p = (vec2f(texel) + 0.5) / u.atlas.xy;
  return Splat(vec4f(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0), rgb9e5(weight) * select(picture, vec3f(1.0), u.light.w > 0.5));
}
@fragment fn splatFragment(input: Splat) -> @location(0) vec4f { return vec4f(input.color, 1.0); }

fn blur(position: vec2f, axis: vec2i) -> vec4f {
  let p = vec2i(position);
  for (var i = 0; i < i32(u.tone.w); i++) {
    let tile = u.tiles[i]; let low = vec2i(tile.xy); let high = low + i32(tile.z) - 1;
    if (all(p >= low) && all(p <= high)) {
      let radius = i32(ceil(tile.w * 2.5)); var sum = vec4f(0.0); var total = 0.0;
      for (var k = -radius; k <= radius; k++) {
        let weight = exp(-f32(k * k) / (2.0 * tile.w * tile.w));
        sum += textureLoad(source, clamp(p + axis * k, low, high), 0) * weight; total += weight;
      }
      return sum / total;
    }
  }
  return textureLoad(source, p, 0);
}
@fragment fn blurXFragment(input: Screen) -> @location(0) vec4f { return blur(input.position.xy, vec2i(1, 0)); }
@fragment fn blurYFragment(input: Screen) -> @location(0) vec4f { return blur(input.position.xy, vec2i(0, 1)); }

// --- scene ---
@group(1) @binding(0) var live: texture_2d<f32>;
@group(1) @binding(2) var white: texture_2d<f32>;
@group(1) @binding(3) var irradiance: texture_2d<f32>;
@group(1) @binding(4) var transmitted: texture_2d<f32>;
@group(1) @binding(5) var<storage, read> probeLight: array<vec4f>;
struct Surface { @builtin(position) position: vec4f, @location(0) uv: vec2f, @location(1) albedo: vec3f, @location(2) bounced: vec3f }
@vertex fn surfaceVertex(@location(0) position: vec3f, @location(1) uv: vec2f, @location(2) albedo: u32, @location(3) probe: u32) -> Surface {
  return Surface(u.mvp * vec4f(position, 1.0), uv, rgb9e5(albedo), probeLight[probe].rgb);
}
@fragment fn surfaceFragment(input: Surface) -> @location(0) vec4f {
  let reference = textureSampleLevel(white, linearSampler, input.uv, 0.0).rgb;
  let ratio = textureSampleLevel(live, linearSampler, input.uv, 0.0).rgb / max(reference, vec3f(1e-7));
  let open = 1.0 - u.light.y;
  let through = mix(open * open, open, textureSampleLevel(transmitted, linearSampler, input.uv, 0.0).r);
  let direct = textureSampleLevel(irradiance, linearSampler, input.uv, 0.0).rgb * clamp(ratio, vec3f(0.0), vec3f(1.5)) * through;
  return vec4f(input.albedo * (direct * u.light.x + input.bounced) / 3.14159265, 1.0);
}

// --- coloured glass: first dims what is behind it, then adds the picture the gauze holds ---
@group(1) @binding(0) var glassRaster: texture_2d<f32>;
struct Glass { @builtin(position) position: vec4f, @location(0) point: vec3f, @location(1) normal: vec3f, @location(2) color: vec3f }
@vertex fn glassVertex(@location(0) position: vec3f, @location(1) normal: vec3f, @location(2) color: vec3f) -> Glass {
  return Glass(u.mvp * vec4f(position, 1.0), position, normal, color);
}
fn fresnel(cosine: f32) -> f32 { return 0.0426 + 0.9574 * pow(1.0 - clamp(cosine, 0.0, 1.0), 5.0); }
fn tint(color: vec3f, cosine: f32) -> vec3f {
  return pow(color, vec3f(u.camera.w / sqrt(1.0 - (1.0 - cosine * cosine) / 2.3104)));
}
@fragment fn glassTintFragment(input: Glass) -> @location(0) vec4f {
  let cosine = abs(dot(normalize(u.camera.xyz - input.point), normalize(input.normal)));
  let clear = 1.0 - fresnel(cosine);
  return vec4f(tint(input.color, cosine) * clear * clear * (1.0 - u.light.y), 1.0);
}
@fragment fn glassGlowFragment(input: Glass) -> @location(0) vec4f {
  let lens = u.projector.xyz; let ray = input.point - lens;
  let hit = lens + ray * (u.projector.w - lens.z) / ray.z;
  let uv = vec2f((hit.x - u.rect.x) / (u.rect.y - u.rect.x), (u.rect.w - hit.y) / (u.rect.w - u.rect.z));
  let picture = textureSampleLevel(glassRaster, linearSampler, uv, 0.0).rgb * textureSampleLevel(glassMask2, linearSampler, uv, 0.0).r;
  let normal = normalize(input.normal); let direction = normalize(ray); let plane = hit - lens;
  let lux = u.light.z * dot(plane, plane) / dot(ray, ray) * abs(dot(direction, normal)) / abs(direction.z);
  let cosine = abs(dot(normalize(u.camera.xyz - input.point), normal));
  let inside = f32(all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0)));
  return vec4f(picture * inside * lux * 0.957 * u.light.y * u.light.x * (1.0 + tint(input.color, cosine)) / 12.5663706, 0.0);
}
@group(1) @binding(2) var glassMask2: texture_2d<f32>;

// --- into the scene: exposure, AgX, contrast; depth so other 3D layers sort with it ---
@group(1) @binding(0) var hdr: texture_2d<f32>;
@group(1) @binding(1) var depthTexture: texture_depth_multisampled_2d;
fn agx(color: vec3f) -> vec3f {
  let inset = mat3x3f(vec3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051), vec3f(0.0784335999999992, 0.878468636469772, 0.0784336), vec3f(0.0792237451477643, 0.0791661274605434, 0.879142973793104));
  let outset = mat3x3f(vec3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438), vec3f(-0.0980208811401368, 1.15190312990417, -0.0980434501171241), vec3f(-0.0990297440797205, -0.0989611768448433, 1.15107367264116));
  let x = clamp((log2(inset * max(color, vec3f(1e-10))) + 12.47393) / 16.5, vec3f(0.0), vec3f(1.0));
  let x2 = x * x; let x4 = x2 * x2;
  let curve = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
  // Contrast turns around middle grey, like the camera looks of Blender's AgX.
  return clamp(outset * min(pow(max(curve, vec3f(0.0)), vec3f(u.tone.y)) * pow(0.5, 1.0 - u.tone.y), vec3f(1.0)), vec3f(0.0), vec3f(1.0));
}
struct Resolved { @location(0) color: vec4f, @builtin(frag_depth) depth: f32 }
@fragment fn resolveFragment(input: Screen) -> Resolved {
  let p = vec2i(input.position.xy); let c = textureLoad(hdr, p, 0);
  if (c.a <= 0.001) { discard; }
  var depth = 1.0;
  for (var i = 0; i < 4; i++) { depth = min(depth, textureLoad(depthTexture, p, i)); }
  let alpha = c.a * u.tone.z;
  // A dither step below one 8-bit level keeps the dark walls free of bands.
  let noise = fract(52.9829189 * fract(dot(input.position.xy, vec2f(0.06711056, 0.00583715)))) - 0.5;
  return Resolved(vec4f((agx(c.rgb / c.a * u.tone.x) + noise / 255.0) * alpha, alpha), depth);
}
