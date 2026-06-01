import type cv from "@techstark/opencv-js";
import type { Point } from "./detectGrid";

type CV = typeof cv;
type Mat = InstanceType<CV["Mat"]>;

/** Output size (px) of the rectified square grid. */
export const WARP_SIZE = 1000;

export interface Rectified {
  /** Perspective-corrected colour image, WARP_SIZE x WARP_SIZE. */
  color: Mat;
  /** Perspective-corrected, re-thresholded binary (ink = white). */
  binary: Mat;
}

/**
 * Warp the four detected corners to a fixed square so the grid becomes
 * axis-aligned. Re-thresholds the warped result for line analysis (cleaner than
 * warping the binary, which interpolates).
 */
export function rectify(
  cvLib: CV,
  color: Mat,
  corners: [Point, Point, Point, Point],
): Rectified {
  const [tl, tr, br, bl] = corners;
  const srcTri = cvLib.matFromArray(4, 1, cvLib.CV_32FC2, [
    tl.x, tl.y,
    tr.x, tr.y,
    br.x, br.y,
    bl.x, bl.y,
  ]);
  const dstTri = cvLib.matFromArray(4, 1, cvLib.CV_32FC2, [
    0, 0,
    WARP_SIZE, 0,
    WARP_SIZE, WARP_SIZE,
    0, WARP_SIZE,
  ]);

  const M = cvLib.getPerspectiveTransform(srcTri, dstTri);
  const warpedColor = new cvLib.Mat();
  cvLib.warpPerspective(
    color,
    warpedColor,
    M,
    new cvLib.Size(WARP_SIZE, WARP_SIZE),
    cvLib.INTER_LINEAR,
    cvLib.BORDER_CONSTANT,
    new cvLib.Scalar(255, 255, 255, 255),
  );

  const gray = new cvLib.Mat();
  cvLib.cvtColor(warpedColor, gray, cvLib.COLOR_RGBA2GRAY);
  const binary = new cvLib.Mat();
  cvLib.adaptiveThreshold(
    gray,
    binary,
    255,
    cvLib.ADAPTIVE_THRESH_GAUSSIAN_C,
    cvLib.THRESH_BINARY_INV,
    25,
    8,
  );

  srcTri.delete();
  dstTri.delete();
  M.delete();
  gray.delete();

  return { color: warpedColor, binary };
}
