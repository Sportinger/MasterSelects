// HAP BC1/BC3 block compression (also BC1 for DXV export).
// One invocation compresses one 4x4 pixel block: bounding box with a 1/16
// inset, covariance-chosen diagonal, least-squares refinement of colour and
// single-channel endpoints. Integer arithmetic throughout, so the result is
// byte-identical to the CPU encoder in services/hap/dxtEncodeCpu.ts.
// Ported from hap-web (src/gpu-shaders.ts ENCODE_WGSL, MIT, same authors);
// change it together with the CPU encoder. encodeBc3Premultiplied (DXV DXT5)
// is MasterSelects' own addition.
// Output words are little-endian, matching tightly packed BC block bytes.

struct Params {
  blocksX: u32,
  blocksY: u32,
  width: u32,
  height: u32,
};

@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> outWords: array<u32>;
@group(0) @binding(2) var<uniform> params: Params;

const COLOR_REFINE_STEPS = 2u;
const CHANNEL_REFINE_STEPS = 2u;

// The block being encoded, as integers 0..255.
var<private> px: array<vec4i, 16>;
var<private> chanIdx: array<u32, 16>;
var<private> chanTrial: array<u32, 16>;

fn loadBlock(bx: u32, by: u32) {
  let maxX = i32(params.width) - 1;
  let maxY = i32(params.height) - 1;
  for (var y = 0u; y < 4u; y++) {
    let sy = min(i32(by * 4u + y), maxY);
    for (var x = 0u; x < 4u; x++) {
      let sx = min(i32(bx * 4u + x), maxX);
      px[y * 4u + x] = vec4i(floor(textureLoad(srcTex, vec2i(sx, sy), 0) * 255.0 + vec4f(0.5)));
    }
  }
}

// floor(c * levels / 255 + 0.5) in integers.
fn pack565(c: vec3i) -> u32 {
  let r = u32(min(31, (62 * c.r + 255) / 510));
  let g = u32(min(63, (126 * c.g + 255) / 510));
  let b = u32(min(31, (62 * c.b + 255) / 510));
  return (r << 11u) | (g << 5u) | b;
}

fn expand565(c: u32) -> vec3i {
  let r5 = (c >> 11u) & 0x1fu;
  let g6 = (c >> 5u) & 0x3fu;
  let b5 = c & 0x1fu;
  return vec3i(i32((r5 << 3u) | (r5 >> 2u)), i32((g6 << 2u) | (g6 >> 4u)), i32((b5 << 3u) | (b5 >> 2u)));
}

fn dist2(a: vec3i, b: vec3i) -> i32 { let d = a - b; return dot(d, d); }

struct ColorFit {
  err: i32,
  bits: u32,
};

// Nearest palette entry per pixel for endpoints c0 > c1. Everything times 3 keeps the mixes integral.
fn assignColors(c0: u32, c1: u32) -> ColorFit {
  let e0 = expand565(c0);
  let e1 = expand565(c1);
  let p0 = 3 * e0;
  let p1 = 3 * e1;
  let p2 = 2 * e0 + e1;
  let p3 = e0 + 2 * e1;
  var fit = ColorFit(0, 0u);
  for (var i = 0u; i < 16u; i++) {
    let v = 3 * px[i].rgb;
    var best = 0u;
    var bestDist = dist2(v, p0);
    let d1 = dist2(v, p1);
    if (d1 < bestDist) { bestDist = d1; best = 1u; }
    let d2 = dist2(v, p2);
    if (d2 < bestDist) { bestDist = d2; best = 2u; }
    let d3 = dist2(v, p3);
    if (d3 < bestDist) { bestDist = d3; best = 3u; }
    fit.bits |= best << (i * 2u);
    fit.err += bestDist;
  }
  return fit;
}

// A least-squares endpoint (3 * num / den, in 0..255) quantized to the given levels, rounding half up.
fn quantizeRefined(num: i32, den: i32, levels: i32) -> u32 {
  if (num <= 0) { return 0u; }
  return u32(min(levels, (6 * levels * num + 255 * den) / (510 * den)));
}

fn pack565Refined(num: vec3i, den: i32) -> u32 {
  return (quantizeRefined(num.r, den, 31) << 11u) | (quantizeRefined(num.g, den, 63) << 5u) | quantizeRefined(num.b, den, 31);
}

// vec2u(endpoints, 2-bit indices), four-color mode.
fn encodeColor() -> vec2u {
  var lo = px[0].rgb;
  var hi = px[0].rgb;
  for (var i = 1u; i < 16u; i++) {
    lo = min(lo, px[i].rgb);
    hi = max(hi, px[i].rgb);
  }

  // Box diagonal: red and blue each run with or against green.
  let mid = lo + hi;
  var covRG = 0;
  var covBG = 0;
  for (var i = 0u; i < 16u; i++) {
    let d = 2 * px[i].rgb - mid;
    covRG += d.r * d.g;
    covBG += d.b * d.g;
  }
  let inset = (hi - lo) / 16;
  var top = hi - inset;
  var bottom = lo + inset;
  if (covRG < 0) { let swap = top.r; top.r = bottom.r; bottom.r = swap; }
  if (covBG < 0) { let swap = top.b; top.b = bottom.b; bottom.b = swap; }

  var c0 = pack565(top);
  var c1 = pack565(bottom);
  if (c0 < c1) { let swap = c0; c0 = c1; c1 = swap; }
  if (c0 == c1) { return vec2u(c0 | (c1 << 16u), 0u); }

  var fit = assignColors(c0, c1);
  for (var refine = 0u; refine < COLOR_REFINE_STEPS; refine++) {
    var a = 0;
    var b = 0;
    var c = 0;
    var at = vec3i(0);
    var bt = vec3i(0);
    for (var i = 0u; i < 16u; i++) {
      let idx = i32((fit.bits >> (i * 2u)) & 3u);
      // Weight of endpoint 0 in thirds: 3, 0, 2, 1.
      let w = select(4 - idx, 3 - 3 * idx, idx < 2);
      let v = 3 - w;
      a += w * w;
      b += w * v;
      c += v * v;
      at += w * px[i].rgb;
      bt += v * px[i].rgb;
    }
    let den = a * c - b * b;
    if (den == 0) { break; }
    var n0 = pack565Refined(at * c - bt * b, den);
    var n1 = pack565Refined(bt * a - at * b, den);
    if (n0 == n1) { break; }
    if (n0 < n1) { let swap = n0; n0 = n1; n1 = swap; }
    let trial = assignColors(n0, n1);
    if (trial.err >= fit.err) { break; }
    fit = trial;
    c0 = n0;
    c1 = n1;
  }
  return vec2u(c0 | (c1 << 16u), fit.bits);
}

// Nearest of the eight ramp values per pixel for endpoints a0 > a1, in sevenths. Fills chanTrial.
fn assignChannel(a0: i32, a1: i32) -> i32 {
  var err = 0;
  for (var i = 0u; i < 16u; i++) {
    let v7 = 7 * px[i].a;
    var best = 0u;
    var bestDist = abs(v7 - 7 * a0);
    let d1 = abs(v7 - 7 * a1);
    if (d1 < bestDist) { bestDist = d1; best = 1u; }
    for (var p = 2; p < 8; p++) {
      let d = abs(v7 - ((8 - p) * a0 + (p - 1) * a1));
      if (d < bestDist) { bestDist = d; best = u32(p); }
    }
    chanTrial[i] = best;
    err += bestDist * bestDist;
  }
  return err;
}

// vec2u of the 8-byte single-channel block (BC3 alpha / BC4), from px[].a.
fn encodeChannel() -> vec2u {
  var a1 = px[0].a;
  var a0 = px[0].a;
  for (var i = 1u; i < 16u; i++) {
    a1 = min(a1, px[i].a);
    a0 = max(a0, px[i].a);
  }
  if (a0 == a1) { return vec2u(u32(a0) | (u32(a1) << 8u), 0u); }

  var err = assignChannel(a0, a1);
  chanIdx = chanTrial;
  for (var refine = 0u; refine < CHANNEL_REFINE_STEPS; refine++) {
    var a = 0;
    var b = 0;
    var c = 0;
    var at = 0;
    var bt = 0;
    for (var i = 0u; i < 16u; i++) {
      let idx = i32(chanIdx[i]);
      // Weight of endpoint 0 in sevenths: 7, 0, 6, 5, 4, 3, 2, 1.
      let w = select(8 - idx, 7 - 7 * idx, idx < 2);
      let v = 7 - w;
      a += w * w;
      b += w * v;
      c += v * v;
      at += w * px[i].a;
      bt += v * px[i].a;
    }
    let den = a * c - b * b;
    if (den == 0) { break; }
    let num0 = at * c - bt * b;
    let num1 = bt * a - at * b;
    var n0 = 0;
    var n1 = 0;
    if (num0 > 0) { n0 = min(255, (14 * num0 + den) / (2 * den)); }
    if (num1 > 0) { n1 = min(255, (14 * num1 + den) / (2 * den)); }
    if (n0 == n1) { break; }
    if (n0 < n1) { let swap = n0; n0 = n1; n1 = swap; }
    let trialErr = assignChannel(n0, n1);
    if (trialErr >= err) { break; }
    err = trialErr;
    a0 = n0;
    a1 = n1;
    chanIdx = chanTrial;
  }

  var idxLo = 0u;
  var idxHi = 0u;
  for (var i = 0u; i < 16u; i++) {
    let best = chanIdx[i];
    let shift = i * 3u;
    if (shift < 32u) {
      idxLo |= best << shift;
      if (shift > 29u) { idxHi |= best >> (32u - shift); }
    } else {
      idxHi |= best << (shift - 32u);
    }
  }
  return vec2u(u32(a0) | (u32(a1) << 8u) | ((idxLo & 0xffffu) << 16u), (idxLo >> 16u) | ((idxHi & 0xffffu) << 16u));
}

// R = Co * scale + 128, G = Cg * scale + 128, B = (scale - 1) * 8, A = Y, all rounded half up.
fn toScaledYCoCg() {
  var maxCo2 = 0; // twice |Co|
  var maxCg4 = 0; // four times |Cg|
  for (var i = 0u; i < 16u; i++) {
    let c = px[i];
    maxCo2 = max(maxCo2, abs(c.r - c.b));
    maxCg4 = max(maxCg4, abs(2 * c.g - c.r - c.b));
  }
  var scale = 1;
  if (maxCo2 < 64 && maxCg4 < 128) { scale = 4; } else if (maxCo2 < 128 && maxCg4 < 256) { scale = 2; }
  for (var i = 0u; i < 16u; i++) {
    let c = px[i];
    px[i] = vec4i(
      clamp(((c.r - c.b) * scale + 257) / 2, 0, 255),
      clamp(((2 * c.g - c.r - c.b) * scale + 514) / 4, 0, 255),
      (scale - 1) * 8,
      (c.r + 2 * c.g + c.b + 2) / 4,
    );
  }
}

fn inRange(gid: vec3u) -> bool { return gid.x < params.blocksX && gid.y < params.blocksY; }

@compute @workgroup_size(8, 8, 1)
fn encodeBc1(@builtin(global_invocation_id) gid: vec3u) {
  if (!inRange(gid)) { return; }
  loadBlock(gid.x, gid.y);
  let color = encodeColor();
  let base = (gid.y * params.blocksX + gid.x) * 2u;
  outWords[base] = color.x;
  outWords[base + 1u] = color.y;
}

@compute @workgroup_size(8, 8, 1)
fn encodeBc3(@builtin(global_invocation_id) gid: vec3u) {
  if (!inRange(gid)) { return; }
  loadBlock(gid.x, gid.y);
  let alpha = encodeChannel();
  let color = encodeColor();
  let base = (gid.y * params.blocksX + gid.x) * 4u;
  outWords[base] = alpha.x;
  outWords[base + 1u] = alpha.y;
  outWords[base + 2u] = color.x;
  outWords[base + 3u] = color.y;
}

// Colour times alpha, rounded: floor((c * a + 127) / 255), as the CPU encoder.
fn premultiplyBlock() {
  for (var i = 0u; i < 16u; i++) {
    let a = px[i].a;
    px[i] = vec4i((px[i].rgb * a + vec3i(127)) / 255, a);
  }
}

@compute @workgroup_size(8, 8, 1)
fn encodeBc3Premultiplied(@builtin(global_invocation_id) gid: vec3u) {
  if (!inRange(gid)) { return; }
  loadBlock(gid.x, gid.y);
  premultiplyBlock();
  let alpha = encodeChannel();
  let color = encodeColor();
  let base = (gid.y * params.blocksX + gid.x) * 4u;
  outWords[base] = alpha.x;
  outWords[base + 1u] = alpha.y;
  outWords[base + 2u] = color.x;
  outWords[base + 3u] = color.y;
}

@compute @workgroup_size(8, 8, 1)
fn encodeYCoCgBc3(@builtin(global_invocation_id) gid: vec3u) {
  if (!inRange(gid)) { return; }
  loadBlock(gid.x, gid.y);
  toScaledYCoCg();
  let luma = encodeChannel();
  let color = encodeColor();
  let base = (gid.y * params.blocksX + gid.x) * 4u;
  outWords[base] = luma.x;
  outWords[base + 1u] = luma.y;
  outWords[base + 2u] = color.x;
  outWords[base + 3u] = color.y;
}

@compute @workgroup_size(8, 8, 1)
fn encodeBc4Alpha(@builtin(global_invocation_id) gid: vec3u) {
  if (!inRange(gid)) { return; }
  loadBlock(gid.x, gid.y);
  let alpha = encodeChannel();
  let base = (gid.y * params.blocksX + gid.x) * 2u;
  outWords[base] = alpha.x;
  outWords[base + 1u] = alpha.y;
}
