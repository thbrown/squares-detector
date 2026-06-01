import type { GLContext } from "../gl/context";
import { downscale, grayscale, gaussianBlur, sobelEdge } from "../gl/ops";
import type { RenderTarget, TexImage } from "../gl/texture";

export interface Preprocessed {
  /** Downscaled colour image — the source warped during rectification. */
  colorSmall: RenderTarget;
  /** Binary edge map (white edges) for Hough line detection. */
  edge: RenderTarget;
  width: number;
  height: number;
  /** Scale applied to the original (<= 1). */
  scale: number;
}

const MAX_DIM = 1200;

/**
 * GPU pre-processing chain: downscale -> grayscale -> blur -> Sobel edge map.
 * Returns the downscaled colour (for warping) and the edge map (for Hough).
 */
export function preprocess(ctx: GLContext, src: TexImage): Preprocessed {
  const longest = Math.max(src.width, src.height);
  const scale = longest > MAX_DIM ? MAX_DIM / longest : 1;
  const width = Math.round(src.width * scale);
  const height = Math.round(src.height * scale);

  const colorSmall = downscale(ctx, src, width, height);
  const gray = grayscale(ctx, colorSmall);
  const blurred = gaussianBlur(ctx, gray, 2, 1.5);
  const edge = sobelEdge(ctx, blurred, 0.25);
  gray.delete();
  blurred.delete();

  return { colorSmall, edge, width, height, scale };
}
