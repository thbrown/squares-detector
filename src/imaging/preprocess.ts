import type cv from "@techstark/opencv-js";

type CV = typeof cv;
type Mat = InstanceType<CV["Mat"]>;

export interface Preprocessed {
  /** Downscaled colour image (RGBA) — source for the final cell crops. */
  color: Mat;
  /** Downscaled grayscale image. */
  gray: Mat;
  /** Binary image, inverted so dark grid lines/ink become white (255). */
  binary: Mat;
  /** Scale factor applied to the original (<= 1). */
  scale: number;
}

const MAX_DIM = 1500;

/**
 * Downscale, grayscale and adaptively threshold the source image.
 *
 * Adaptive (local) thresholding is used so uneven lighting, shadows and both
 * thick and thin lines binarize cleanly. The result is inverted (THRESH_*_INV)
 * so foreground ink is white — the convention expected by findContours and the
 * morphology line extraction downstream.
 */
export function preprocess(cvLib: CV, src: Mat): Preprocessed {
  const longest = Math.max(src.rows, src.cols);
  const scale = longest > MAX_DIM ? MAX_DIM / longest : 1;

  const color = new cvLib.Mat();
  if (scale < 1) {
    cvLib.resize(
      src,
      color,
      new cvLib.Size(Math.round(src.cols * scale), Math.round(src.rows * scale)),
      0,
      0,
      cvLib.INTER_AREA,
    );
  } else {
    src.copyTo(color);
  }

  const gray = new cvLib.Mat();
  cvLib.cvtColor(color, gray, cvLib.COLOR_RGBA2GRAY);

  // Light denoise before thresholding to avoid speckle in the binary image.
  const blurred = new cvLib.Mat();
  cvLib.GaussianBlur(gray, blurred, new cvLib.Size(3, 3), 0);

  const binary = new cvLib.Mat();
  cvLib.adaptiveThreshold(
    blurred,
    binary,
    255,
    cvLib.ADAPTIVE_THRESH_GAUSSIAN_C,
    cvLib.THRESH_BINARY_INV,
    Math.max(15, (Math.round(longest * scale * 0.02) | 1)), // odd block size ~2% of image
    8,
  );
  blurred.delete();

  return { color, gray, binary, scale };
}
