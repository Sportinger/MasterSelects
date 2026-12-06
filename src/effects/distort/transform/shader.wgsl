// Transform: reads the incoming picture through the inverse matrix (geometry.ts). Each row's w is a crop side.
struct TransformParams {
  row0: vec4f,   // w: crop left
  row1: vec4f,   // w: crop top
  row2: vec4f,   // w: crop right
  look: vec4f,   // softness, opacity, edges (0 transparent, 1 repeat, 2 mirror, 3 clamp), crop bottom
  _pad: vec4f,
};
@group(0) @binding(0) var texSampler: sampler;
@group(0) @binding(1) var inputTex: texture_2d<f32>;
@group(0) @binding(2) var<uniform> params: TransformParams;

/** Premultiplied picture at `uv`; `pixel` is the size of one output pixel in source UV (soft edges). */
fn transformRead(uv: vec2f, pixel: vec2f) -> vec4f {
  let edges = params.look.z;
  var at = uv;
  if (edges > 2.5) { at = clamp(uv, vec2f(0.0), vec2f(1.0)); }
  else if (edges > 1.5) { at = 1.0 - abs(fract(uv * 0.5) * 2.0 - 1.0); }
  else if (edges > 0.5) { at = fract(uv); }
  let low = vec2f(params.row0.w, params.row1.w);
  let high = vec2f(1.0 - params.row2.w, 1.0 - params.look.w);
  let inset = min(at - low, high - at);
  // A side that is not cropped has no edge when the picture goes on beyond it.
  let open = edges > 0.5;
  let cover = clamp(inset / max(pixel, vec2f(0.00001)) + 0.5, vec2f(0.0), vec2f(1.0));
  let softness = params.look.x;
  let soft = select(vec2f(1.0), smoothstep(vec2f(0.0), vec2f(max(softness, 0.00001)), inset), softness > 0.0);
  let whole = vec2<bool>(open && low.x <= 0.0 && high.x >= 1.0, open && low.y <= 0.0 && high.y >= 1.0);
  let axes = select(cover * soft, vec2f(1.0), whole);
  return distortSamplePremultiplied(inputTex, at) * axes.x * axes.y * select(1.0, 0.0, any(high <= low));
}

@fragment
fn transformFragment(input: VertexOutput) -> @location(0) vec4f {
  let point = vec3f(input.uv, 1.0);
  let w = dot(params.row2.xyz, point);
  let uv = vec2f(dot(params.row0.xyz, point), dot(params.row1.xyz, point)) / max(w, 0.00001);
  let dx = dpdx(uv);
  let dy = dpdy(uv);
  // Behind the viewer, or so far towards the horizon that nothing readable is left.
  if (w <= 0.00001 || params.look.y <= 0.0) { return vec4f(0.0); }
  let pixel = abs(dx) + abs(dy);
  // Four reads spread over the pixel as the picture shrinks; at full size they meet in one exact read.
  let footprint = max(length(dx * vec2f(textureDimensions(inputTex))), length(dy * vec2f(textureDimensions(inputTex))));
  let spread = clamp(footprint - 1.0, 0.0, 1.0);
  var color = vec4f(0.0);
  if (spread <= 0.01) {
    color = transformRead(uv, pixel);
  } else {
    let a = (dx * 0.125 + dy * 0.375) * spread;
    let b = (dx * 0.375 - dy * 0.125) * spread;
    color = (transformRead(uv + a, pixel) + transformRead(uv - a, pixel) + transformRead(uv + b, pixel) + transformRead(uv - b, pixel)) * 0.25;
  }
  return vec4f(color.rgb / max(color.a, 0.000001), color.a * params.look.y);
}
