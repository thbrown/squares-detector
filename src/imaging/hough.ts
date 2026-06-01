// Hough-transform line detection and grid-quad recovery on a binary edge map.
// Pure CPU (the accumulator is inherently a scatter/reduce); runs on a
// downscaled edge image so it is fast.

import type { Point } from "./homography";

export interface Line {
  /** Normal angle in radians, 0..π. Line: x·cosθ + y·sinθ = ρ. */
  theta: number;
  rho: number;
  votes: number;
}

const THETA_STEPS = 180; // 1° resolution

/** Run a Hough transform; return peak lines sorted by vote count (desc). */
export function houghLines(
  edge: Uint8Array,
  width: number,
  height: number,
  opts: { minVoteRatio?: number; nmsTheta?: number; nmsRho?: number } = {},
): Line[] {
  const { minVoteRatio = 0.35, nmsTheta = 5, nmsRho = 20 } = opts;
  const diag = Math.ceil(Math.hypot(width, height));
  const rhoBins = 2 * diag + 1;
  const acc = new Int32Array(THETA_STEPS * rhoBins);

  const cos = new Float64Array(THETA_STEPS);
  const sin = new Float64Array(THETA_STEPS);
  for (let t = 0; t < THETA_STEPS; t++) {
    const a = (t * Math.PI) / THETA_STEPS;
    cos[t] = Math.cos(a);
    sin[t] = Math.sin(a);
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (edge[y * width + x] < 128) continue;
      for (let t = 0; t < THETA_STEPS; t++) {
        const rho = Math.round(x * cos[t] + y * sin[t]) + diag;
        acc[t * rhoBins + rho]++;
      }
    }
  }

  let max = 0;
  for (let i = 0; i < acc.length; i++) if (acc[i] > max) max = acc[i];
  const threshold = Math.max(20, max * minVoteRatio);

  // Collect local maxima above threshold.
  const peaks: Line[] = [];
  for (let t = 0; t < THETA_STEPS; t++) {
    for (let r = 1; r < rhoBins - 1; r++) {
      const v = acc[t * rhoBins + r];
      if (v < threshold) continue;
      if (v < acc[t * rhoBins + r - 1] || v < acc[t * rhoBins + r + 1]) continue;
      peaks.push({ theta: (t * Math.PI) / THETA_STEPS, rho: r - diag, votes: v });
    }
  }
  peaks.sort((a, b) => b.votes - a.votes);

  // Non-maximum suppression in (θ, ρ) space.
  const kept: Line[] = [];
  const dTheta = (nmsTheta * Math.PI) / 180;
  for (const p of peaks) {
    if (
      kept.every(
        (k) => Math.abs(k.theta - p.theta) > dTheta || Math.abs(k.rho - p.rho) > nmsRho,
      )
    ) {
      kept.push(p);
    }
  }
  return kept;
}

/** Intersection of two lines in (θ, ρ) normal form, or null if near-parallel. */
function intersect(a: Line, b: Line): Point | null {
  const det = Math.cos(a.theta) * Math.sin(b.theta) - Math.cos(b.theta) * Math.sin(a.theta);
  if (Math.abs(det) < 1e-9) return null;
  return {
    x: (a.rho * Math.sin(b.theta) - b.rho * Math.sin(a.theta)) / det,
    y: (b.rho * Math.cos(a.theta) - a.rho * Math.cos(b.theta)) / det,
  };
}

/**
 * Recover the grid quad from edges: detect lines, split into near-vertical and
 * near-horizontal families, take the outermost of each, and intersect them.
 * Returns ordered [TL, TR, BR, BL] or null if four borders can't be found.
 */
export function detectQuadFromEdges(
  edge: Uint8Array,
  width: number,
  height: number,
): [Point, Point, Point, Point] | null {
  const lines = houghLines(edge, width, height);
  if (lines.length < 4) return null;

  const TOL = (25 * Math.PI) / 180;
  const vertical: Line[] = []; // normal ~horizontal: θ near 0 or π
  const horizontal: Line[] = []; // normal ~vertical: θ near π/2
  for (const l of lines) {
    if (l.theta < TOL || l.theta > Math.PI - TOL) vertical.push(l);
    else if (Math.abs(l.theta - Math.PI / 2) < TOL) horizontal.push(l);
  }
  if (vertical.length < 2 || horizontal.length < 2) return null;

  // x-position of a (near-)vertical line at mid-height; y of a horizontal line
  // at mid-width. Used to find the outermost borders.
  const midY = height / 2;
  const midX = width / 2;
  const xAt = (l: Line) => (l.rho - midY * Math.sin(l.theta)) / Math.cos(l.theta);
  const yAt = (l: Line) => (l.rho - midX * Math.cos(l.theta)) / Math.sin(l.theta);

  const left = vertical.reduce((m, l) => (xAt(l) < xAt(m) ? l : m));
  const right = vertical.reduce((m, l) => (xAt(l) > xAt(m) ? l : m));
  const top = horizontal.reduce((m, l) => (yAt(l) < yAt(m) ? l : m));
  const bottom = horizontal.reduce((m, l) => (yAt(l) > yAt(m) ? l : m));

  const tl = intersect(top, left);
  const tr = intersect(top, right);
  const br = intersect(bottom, right);
  const bl = intersect(bottom, left);
  if (!tl || !tr || !br || !bl) return null;
  return [tl, tr, br, bl];
}

/** Fallback: axis-aligned bounding box of all edge pixels, as a quad. */
export function edgeBoundingBox(
  edge: Uint8Array,
  width: number,
  height: number,
): [Point, Point, Point, Point] | null {
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let count = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (edge[y * width + x] < 128) continue;
      count++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (count === 0 || maxX - minX < width * 0.3 || maxY - minY < height * 0.3) return null;
  return [
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ];
}
