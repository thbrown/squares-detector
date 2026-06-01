// Reusable WebGL2 image ops. Each takes a GLContext + input texture(s) and
// returns a new RenderTarget; callers delete inputs/intermediates they own.
//
// Orientation convention: textures are uploaded with UNPACK_FLIP_Y = true
// (see textureFromSource), which makes every texture — source and rendered —
// consistently store image-row 0 at the bottom (GL origin). readback.ts flips
// back to image space so all CPU code works in normal top-left coordinates.
// warpPerspective accounts for this with explicit flips in its shader.

import { GLContext } from "./context";
import { RenderTarget, type TexImage } from "./texture";
import {
  ADAPTIVE,
  BOX,
  GAUSS,
  GRAYSCALE,
  IDENTITY,
  SOBEL_EDGE,
  WARP,
} from "./shaders";

export function downscale(ctx: GLContext, src: TexImage, w: number, h: number): RenderTarget {
  const out = new RenderTarget(ctx.gl, w, h);
  return ctx.run("identity", IDENTITY, out, (_gl, prog) => {
    ctx.bindInput(prog, "u_tex", src, 0);
  });
}

export function grayscale(ctx: GLContext, src: TexImage): RenderTarget {
  const out = new RenderTarget(ctx.gl, src.width, src.height);
  return ctx.run("grayscale", GRAYSCALE, out, (_gl, prog) => {
    ctx.bindInput(prog, "u_tex", src, 0);
  });
}

function separablePass(
  ctx: GLContext,
  key: string,
  shader: string,
  src: TexImage,
  radius: number,
  sigma: number,
): RenderTarget {
  const { gl } = ctx;
  const tmp = new RenderTarget(gl, src.width, src.height);
  ctx.run(key, shader, tmp, (_g, prog) => {
    ctx.bindInput(prog, "u_tex", src, 0);
    gl.uniform2f(gl.getUniformLocation(prog, "u_step"), 1 / src.width, 0);
    gl.uniform1i(gl.getUniformLocation(prog, "u_radius"), radius);
    gl.uniform1f(gl.getUniformLocation(prog, "u_sigma"), sigma);
  });
  const out = new RenderTarget(gl, src.width, src.height);
  ctx.run(key, shader, out, (_g, prog) => {
    ctx.bindInput(prog, "u_tex", tmp, 0);
    gl.uniform2f(gl.getUniformLocation(prog, "u_step"), 0, 1 / src.height);
    gl.uniform1i(gl.getUniformLocation(prog, "u_radius"), radius);
    gl.uniform1f(gl.getUniformLocation(prog, "u_sigma"), sigma);
  });
  tmp.delete();
  return out;
}

export function gaussianBlur(ctx: GLContext, src: TexImage, radius = 2, sigma = 1.5): RenderTarget {
  return separablePass(ctx, "gauss", GAUSS, src, radius, sigma);
}

export function boxBlur(ctx: GLContext, src: TexImage, radius: number): RenderTarget {
  return separablePass(ctx, "box", BOX, src, radius, 1);
}

export function sobelEdge(ctx: GLContext, gray: TexImage, threshold = 0.25): RenderTarget {
  const out = new RenderTarget(ctx.gl, gray.width, gray.height);
  return ctx.run("sobel", SOBEL_EDGE, out, (gl, prog) => {
    ctx.bindInput(prog, "u_tex", gray, 0);
    gl.uniform1f(gl.getUniformLocation(prog, "u_threshold"), threshold);
  });
}

/** Adaptive threshold: ink where gray < localMean(radius) - c. Returns binary. */
export function adaptiveThreshold(
  ctx: GLContext,
  gray: TexImage,
  radius: number,
  c = 0.03,
): RenderTarget {
  const mean = boxBlur(ctx, gray, radius);
  const out = new RenderTarget(ctx.gl, gray.width, gray.height);
  ctx.run("adaptive", ADAPTIVE, out, (gl, prog) => {
    ctx.bindInput(prog, "u_gray", gray, 0);
    ctx.bindInput(prog, "u_mean", mean, 1);
    gl.uniform1f(gl.getUniformLocation(prog, "u_c"), c);
  });
  mean.delete();
  return out;
}

/**
 * Perspective-warp `src` into a `size`x`size` target. `h` is a column-major
 * mat3 mapping a destination (image-space) pixel to a source (image-space)
 * pixel. The shader applies the upload Y-flip internally so corners can be
 * given in plain top-left image coordinates.
 */
export function warpPerspective(
  ctx: GLContext,
  src: TexImage,
  h: Float32Array,
  size: number,
): RenderTarget {
  const out = new RenderTarget(ctx.gl, size, size);
  return ctx.run("warp", WARP, out, (gl, prog) => {
    ctx.bindInput(prog, "u_tex", src, 0);
    gl.uniformMatrix3fv(gl.getUniformLocation(prog, "u_h"), false, h);
    gl.uniform2f(gl.getUniformLocation(prog, "u_srcSize"), src.width, src.height);
  });
}
