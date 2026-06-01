// Read render targets back to CPU arrays, flipping to top-left image space
// (readPixels returns rows bottom-up; our textures store image-row 0 at the
// bottom — see ops.ts orientation note).

import type { GLContext } from "./context";
import type { RenderTarget } from "./texture";

/** Read RGBA bytes in top-left image order. */
export function readRGBA(ctx: GLContext, rt: RenderTarget): Uint8ClampedArray<ArrayBuffer> {
  const { gl } = ctx;
  const { width, height } = rt;
  const raw = new Uint8Array(width * height * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, rt.framebuffer);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, raw);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  // Flip vertically (bottom-up -> top-down).
  const out = new Uint8ClampedArray(width * height * 4);
  const rowBytes = width * 4;
  for (let y = 0; y < height; y++) {
    const src = (height - 1 - y) * rowBytes;
    out.set(raw.subarray(src, src + rowBytes), y * rowBytes);
  }
  return out;
}

/** Read a single channel (default red) as a width*height array, image order. */
export function readChannel(ctx: GLContext, rt: RenderTarget, channel = 0): Uint8Array {
  const rgba = readRGBA(ctx, rt);
  const { width, height } = rt;
  const out = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) out[i] = rgba[i * 4 + channel];
  return out;
}

/** Read a render target into an ImageData (for drawing to a 2D canvas). */
export function readImageData(ctx: GLContext, rt: RenderTarget): ImageData {
  return new ImageData(readRGBA(ctx, rt), rt.width, rt.height);
}
