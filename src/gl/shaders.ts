// Fragment shaders for the reusable image ops. All share the full-screen-
// triangle vertex shader in context.ts and write a single RGBA8 output.

const HEAD = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform vec2 u_resolution;`;

/** Pass-through sampler — used for downscale (render into a smaller target). */
export const IDENTITY = `${HEAD}
uniform sampler2D u_tex;
void main() { fragColor = texture(u_tex, v_uv); }`;

/** RGB -> luminance, written to all channels. */
export const GRAYSCALE = `${HEAD}
uniform sampler2D u_tex;
void main() {
  vec3 c = texture(u_tex, v_uv).rgb;
  float y = dot(c, vec3(0.299, 0.587, 0.114));
  fragColor = vec4(vec3(y), 1.0);
}`;

// Separable 1-D blur shared by Gaussian (weighted) and box (uniform) variants.
// u_step is the per-tap offset in UV (texel * direction). Compile-time max
// radius of 64 keeps the loop bounds static for strict GLSL compilers.
function separable(weighted: boolean): string {
  return `${HEAD}
uniform sampler2D u_tex;
uniform vec2 u_step;
uniform int u_radius;
uniform float u_sigma;
void main() {
  float sum = 0.0;
  float wsum = 0.0;
  for (int i = -64; i <= 64; i++) {
    if (i < -u_radius || i > u_radius) continue;
    float w = ${weighted ? "exp(-float(i*i) / (2.0 * u_sigma * u_sigma))" : "1.0"};
    sum += texture(u_tex, v_uv + float(i) * u_step).r * w;
    wsum += w;
  }
  float v = sum / wsum;
  fragColor = vec4(vec3(v), 1.0);
}`;
}

export const GAUSS = separable(true);
export const BOX = separable(false);

/** 3x3 Sobel gradient magnitude, thresholded to a binary edge map (white edges). */
export const SOBEL_EDGE = `${HEAD}
uniform sampler2D u_tex;
uniform float u_threshold;
float lum(vec2 uv) { return texture(u_tex, uv).r; }
void main() {
  vec2 t = 1.0 / u_resolution;
  float tl = lum(v_uv + vec2(-t.x,  t.y));
  float tc = lum(v_uv + vec2( 0.0,  t.y));
  float tr = lum(v_uv + vec2( t.x,  t.y));
  float ml = lum(v_uv + vec2(-t.x,  0.0));
  float mr = lum(v_uv + vec2( t.x,  0.0));
  float bl = lum(v_uv + vec2(-t.x, -t.y));
  float bc = lum(v_uv + vec2( 0.0, -t.y));
  float br = lum(v_uv + vec2( t.x, -t.y));
  float gx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);
  float gy = (tl + 2.0 * tc + tr) - (bl + 2.0 * bc + br);
  float mag = length(vec2(gx, gy)) / 4.0;   // normalize ~0..1.4
  float e = step(u_threshold, mag);
  fragColor = vec4(vec3(e), 1.0);
}`;

/** Adaptive threshold: ink (white) where gray < localMean - C. */
export const ADAPTIVE = `${HEAD}
uniform sampler2D u_gray;
uniform sampler2D u_mean;
uniform float u_c;
void main() {
  float g = texture(u_gray, v_uv).r;
  float m = texture(u_mean, v_uv).r;
  float ink = step(g, m - u_c);   // 1 when g < m - c
  fragColor = vec4(vec3(ink), 1.0);
}`;

/**
 * Perspective warp. u_h maps an output (destination) pixel to a source pixel
 * (column-major mat3). Samples u_tex; pixels mapping outside the source are
 * filled white (background).
 */
export const WARP = `${HEAD}
uniform sampler2D u_tex;
uniform mat3 u_h;
uniform vec2 u_srcSize;
void main() {
  // Destination pixel in top-left image space (undo the framebuffer Y-flip).
  vec2 dstPix = vec2(v_uv.x, 1.0 - v_uv.y) * u_resolution;
  vec3 s = u_h * vec3(dstPix, 1.0);
  vec2 srcImg = s.xy / s.z;                 // source pixel, top-left image space
  // Sample uv; re-apply the Y-flip because the texture was uploaded flipped.
  vec2 srcUv = vec2(srcImg.x / u_srcSize.x, 1.0 - srcImg.y / u_srcSize.y);
  if (srcUv.x < 0.0 || srcUv.x > 1.0 || srcUv.y < 0.0 || srcUv.y > 1.0) {
    fragColor = vec4(1.0);
  } else {
    fragColor = texture(u_tex, srcUv);
  }
}`;
