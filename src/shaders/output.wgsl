// Output shader - renders composited result to canvas
// When showTransparencyGrid is enabled, renders a checkerboard pattern
// behind transparent areas (like After Effects transparency grid)

struct OutputUniforms {
  showTransparencyGrid: u32,  // 1 = show checkerboard behind transparent areas
  outputWidth: f32,
  outputHeight: f32,
  _padding: f32,
};

struct VertexOutput {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vertexMain(@builtin(vertex_index) vertexIndex: u32) -> VertexOutput {
  // One oversized triangle avoids a diagonal primitive boundary. Some Android
  // PowerVR WebGPU drivers can drop the second triangle of a fullscreen quad.
  let x = f32((vertexIndex << 1u) & 2u);
  let y = f32(vertexIndex & 2u);
  var output: VertexOutput;
  output.position = vec4f(x * 2.0 - 1.0, y * 2.0 - 1.0, 0.0, 1.0);
  output.uv = vec2f(x, 1.0 - y);
  return output;
}

@group(0) @binding(0) var texSampler: sampler;
@group(0) @binding(1) var inputTexture: texture_2d<f32>;
@group(0) @binding(2) var<uniform> uniforms: OutputUniforms;

@fragment
fn fragmentMain(input: VertexOutput) -> @location(0) vec4f {
  // Mode 2: Stacked alpha — top half = RGB, bottom half = alpha as grayscale
  // Both samples must happen unconditionally (textureSample requires uniform control flow)
  if (uniforms.showTransparencyGrid == 2u) {
    let topUV = vec2f(input.uv.x, input.uv.y * 2.0);
    let botUV = vec2f(input.uv.x, (input.uv.y - 0.5) * 2.0);
    let topColor = textureSample(inputTexture, texSampler, topUV);
    let botColor = textureSample(inputTexture, texSampler, botUV);
    let isBottom = input.uv.y >= 0.5;
    let rgb = select(topColor.rgb, vec3f(botColor.a), isBottom);
    return vec4f(rgb, 1.0);
  }

  let color = textureSample(inputTexture, texSampler, input.uv);

  if (uniforms.showTransparencyGrid == 1u && color.a < 1.0) {
    // Generate checkerboard pattern in pixel coordinates
    let pixelX = input.uv.x * uniforms.outputWidth;
    let pixelY = input.uv.y * uniforms.outputHeight;
    let checkerSize = 24.0;
    let cx = floor(pixelX / checkerSize);
    let cy = floor(pixelY / checkerSize);
    let checker = (u32(cx) + u32(cy)) % 2u;
    let light = 0.25;  // #404040
    let dark = 0.19;   // #303030
    let bg = select(dark, light, checker == 0u);
    let checkerColor = vec3f(bg);

    // The composited colour is premultiplied (colour over black): add it over the checkerboard.
    let result = checkerColor * (1.0 - color.a) + color.rgb;
    return vec4f(result, 1.0);
  }

  // No transparency grid: composite over black
  return vec4f(color.rgb, 1.0);
}
