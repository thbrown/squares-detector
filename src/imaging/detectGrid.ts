import type cv from "@techstark/opencv-js";

type CV = typeof cv;
type Mat = InstanceType<CV["Mat"]>;

export interface Point {
  x: number;
  y: number;
}

/** Order four points as [top-left, top-right, bottom-right, bottom-left]. */
export function orderCorners(pts: Point[]): [Point, Point, Point, Point] {
  const bySum = [...pts].sort((a, b) => a.x + a.y - (b.x + b.y));
  const tl = bySum[0];
  const br = bySum[3];
  const byDiff = [...pts].sort((a, b) => a.x - a.y - (b.x - b.y));
  const bl = byDiff[0];
  const tr = byDiff[3];
  return [tl, tr, br, bl];
}

/**
 * Find the grid border as the largest convex 4-point contour. Returns ordered
 * corners, or null when no suitable quad exists (e.g. a borderless grid).
 */
export function detectQuad(cvLib: CV, binary: Mat): [Point, Point, Point, Point] | null {
  const imgArea = binary.rows * binary.cols;
  const contours = new cvLib.MatVector();
  const hierarchy = new cvLib.Mat();
  cvLib.findContours(
    binary,
    contours,
    hierarchy,
    cvLib.RETR_EXTERNAL,
    cvLib.CHAIN_APPROX_SIMPLE,
  );

  let best: [Point, Point, Point, Point] | null = null;
  let bestArea = imgArea * 0.2; // ignore anything smaller than 20% of the image

  for (let i = 0; i < contours.size(); i++) {
    const cnt = contours.get(i);
    const area = cvLib.contourArea(cnt);
    if (area > bestArea) {
      const peri = cvLib.arcLength(cnt, true);
      const approx = new cvLib.Mat();
      cvLib.approxPolyDP(cnt, approx, 0.02 * peri, true);
      if (approx.rows === 4 && cvLib.isContourConvex(approx)) {
        const d = approx.data32S;
        const pts: Point[] = [
          { x: d[0], y: d[1] },
          { x: d[2], y: d[3] },
          { x: d[4], y: d[5] },
          { x: d[6], y: d[7] },
        ];
        best = orderCorners(pts);
        bestArea = area;
      }
      approx.delete();
    }
    cnt.delete();
  }

  contours.delete();
  hierarchy.delete();
  return best;
}

/**
 * Extract a mask of long horizontal + vertical strokes via morphology. Used as
 * the borderless-grid fallback and (on the rectified image) for segmentation.
 * `divisor` controls the minimum line length relative to the image size.
 */
export function extractLineMask(cvLib: CV, binary: Mat, divisor = 15): { h: Mat; v: Mat } {
  const hSize = Math.max(10, Math.round(binary.cols / divisor));
  const vSize = Math.max(10, Math.round(binary.rows / divisor));

  const h = new cvLib.Mat();
  const hKernel = cvLib.getStructuringElement(cvLib.MORPH_RECT, new cvLib.Size(hSize, 1));
  cvLib.morphologyEx(binary, h, cvLib.MORPH_OPEN, hKernel);
  hKernel.delete();

  const v = new cvLib.Mat();
  const vKernel = cvLib.getStructuringElement(cvLib.MORPH_RECT, new cvLib.Size(1, vSize));
  cvLib.morphologyEx(binary, v, cvLib.MORPH_OPEN, vKernel);
  vKernel.delete();

  return { h, v };
}

/**
 * Fallback when no quad is found: take the axis-aligned bounding box of all grid
 * line pixels. No perspective correction, but works for flat scans/screenshots.
 */
export function gridBoundingBox(
  cvLib: CV,
  binary: Mat,
): [Point, Point, Point, Point] | null {
  const { h, v } = extractLineMask(cvLib, binary);
  const lines = new cvLib.Mat();
  cvLib.add(h, v, lines);
  h.delete();
  v.delete();

  const nonZero = new cvLib.Mat();
  cvLib.findNonZero(lines, nonZero);
  let quad: [Point, Point, Point, Point] | null = null;
  if (nonZero.rows > 0) {
    const rect = cvLib.boundingRect(nonZero);
    // Require the line structure to cover a meaningful area to count as a grid.
    if (rect.width > binary.cols * 0.3 && rect.height > binary.rows * 0.3) {
      quad = [
        { x: rect.x, y: rect.y },
        { x: rect.x + rect.width, y: rect.y },
        { x: rect.x + rect.width, y: rect.y + rect.height },
        { x: rect.x, y: rect.y + rect.height },
      ];
    }
  }
  nonZero.delete();
  lines.delete();
  return quad;
}
