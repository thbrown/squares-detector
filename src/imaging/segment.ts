import type cv from "@techstark/opencv-js";
import { extractLineMask } from "./detectGrid";
import { dominantPeriod, findPeaks } from "./signal";

type CV = typeof cv;
type Mat = InstanceType<CV["Mat"]>;

export interface Segmentation {
  /** Vertical divider x-positions (left border .. right border). */
  xLines: number[];
  /** Horizontal divider y-positions (top border .. bottom border). */
  yLines: number[];
}

// cv.REDUCE_SUM is a runtime-only enum value (not in @techstark's type defs).
const REDUCE_SUM = 0;

// A Super-Bowl squares board is 10x10 content, optionally +1 header row/col, so
// expect somewhere between this many cells per axis. The FFT searches this band
// for the dominant periodicity.
const MIN_CELLS = 7;
const MAX_CELLS = 16;

/** Reduce a single-channel mask to a 1-D profile along the given axis. */
function profile(cvLib: CV, mask: Mat, dim: 0 | 1, length: number): Float64Array {
  // dim 0 -> sum over rows, one value per column; dim 1 -> per row.
  const reduced = new cvLib.Mat();
  cvLib.reduce(mask, reduced, dim, REDUCE_SUM, cvLib.CV_32F);
  const src = reduced.data32F;
  const out = new Float64Array(length);
  for (let i = 0; i < length; i++) out[i] = src[i];
  reduced.delete();
  return out;
}

/**
 * Determine divider positions along one axis from a line profile.
 *
 * FFT gives the cell COUNT (the dominant periodicity); peak detection gives the
 * exact interior line positions. When the two agree we use the measured peaks
 * (handles a header row/col of a different size); otherwise we fall back to an
 * evenly spaced lattice of the FFT-derived count.
 */
function dividers(profileData: Float64Array, length: number): number[] {
  const { period, cycles } = dominantPeriod(profileData, MIN_CELLS, MAX_CELLS);
  const cells = Math.max(1, Math.round(cycles));
  const expectedInterior = cells - 1; // interior lines, excluding the two borders

  const peaks = findPeaks(profileData, period * 0.5, 0.3);
  // Interior peaks only — the outer borders are implicit at 0 and `length`.
  const interior = peaks.filter((p) => p > period * 0.4 && p < length - period * 0.4);

  if (interior.length > 0 && Math.abs(interior.length - expectedInterior) <= 1) {
    return [0, ...interior, length];
  }
  // Evenly spaced fallback.
  return Array.from({ length: cells + 1 }, (_, i) => Math.round((i * length) / cells));
}

/**
 * Find the grid's cell boundaries on the rectified binary image using
 * morphology line masks + FFT-assisted profile analysis.
 */
export function segment(cvLib: CV, binary: Mat): Segmentation {
  const { h, v } = extractLineMask(cvLib, binary, 20);

  // Vertical lines -> sum over rows -> per-column profile -> x dividers.
  const xProfile = profile(cvLib, v, 0, binary.cols);
  // Horizontal lines -> sum over columns -> per-row profile -> y dividers.
  const yProfile = profile(cvLib, h, 1, binary.rows);

  h.delete();
  v.delete();

  return {
    xLines: dividers(xProfile, binary.cols),
    yLines: dividers(yProfile, binary.rows),
  };
}
