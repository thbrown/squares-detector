import type cv from "@techstark/opencv-js";

type CV = typeof cv;
type Mat = InstanceType<CV["Mat"]>;

/** Render an OpenCV Mat (RGBA) onto a new canvas. */
export function matToCanvas(cvLib: CV, mat: Mat): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = mat.cols;
  canvas.height = mat.rows;
  cvLib.imshow(canvas, mat);
  return canvas;
}

/**
 * Crop a sub-rectangle out of a source canvas into a new canvas, optionally
 * scaled (scale > 1 upsamples — helps OCR on small cells and keeps crops crisp).
 */
export function cropCanvas(
  src: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  scale = 1,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}
