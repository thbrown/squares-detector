import { dominantPeriod, findPeaks } from "./signal";

export interface Segmentation {
  /** Vertical divider x-positions (left border .. right border). */
  xLines: number[];
  /** Horizontal divider y-positions (top border .. bottom border). */
  yLines: number[];
}

// A Super-Bowl squares board is 10x10 content, optionally +1 header row/col, so
// expect somewhere between this many cells per axis. The FFT searches this band.
const MIN_CELLS = 7;
const MAX_CELLS = 16;

/**
 * Per-column longest vertical ink run. A vertical grid line spans (almost) the
 * full height and yields a large value; digit/initial strokes are short, so this
 * cheaply isolates line structure (a directional-morphology stand-in) and gives
 * a profile with sharp peaks at the vertical dividers.
 */
function verticalRunProfile(bin: Uint8Array, width: number, height: number): Float64Array {
  const prof = new Float64Array(width);
  for (let x = 0; x < width; x++) {
    let run = 0;
    let best = 0;
    for (let y = 0; y < height; y++) {
      if (bin[y * width + x] >= 128) {
        run++;
        if (run > best) best = run;
      } else {
        run = 0;
      }
    }
    prof[x] = best;
  }
  return prof;
}

/** Per-row longest horizontal ink run (peaks at horizontal dividers). */
function horizontalRunProfile(bin: Uint8Array, width: number, height: number): Float64Array {
  const prof = new Float64Array(height);
  for (let y = 0; y < height; y++) {
    const off = y * width;
    let run = 0;
    let best = 0;
    for (let x = 0; x < width; x++) {
      if (bin[off + x] >= 128) {
        run++;
        if (run > best) best = run;
      } else {
        run = 0;
      }
    }
    prof[y] = best;
  }
  return prof;
}

/**
 * Divider positions along one axis. FFT gives the cell COUNT (dominant
 * periodicity); peak detection gives exact interior positions. When they agree
 * we use measured peaks (handles a header band of a different size); otherwise
 * we fall back to an evenly spaced lattice of the FFT-derived count.
 */
function dividers(profile: Float64Array, length: number): number[] {
  const { period, cycles } = dominantPeriod(profile, MIN_CELLS, MAX_CELLS);
  const cells = Math.max(1, Math.round(cycles));
  const expectedInterior = cells - 1;

  const peaks = findPeaks(profile, period * 0.5, 0.3);
  const interior = peaks.filter((p) => p > period * 0.4 && p < length - period * 0.4);

  if (interior.length > 0 && Math.abs(interior.length - expectedInterior) <= 1) {
    return [0, ...interior, length];
  }
  return Array.from({ length: cells + 1 }, (_, i) => Math.round((i * length) / cells));
}

/**
 * Find the grid's cell boundaries on the rectified binary image (ink = 255).
 */
export function segment(binary: Uint8Array, width: number, height: number): Segmentation {
  return {
    xLines: dividers(verticalRunProfile(binary, width, height), width),
    yLines: dividers(horizontalRunProfile(binary, width, height), height),
  };
}
