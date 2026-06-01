// Headless sanity check for the FFT-based segmentation math.
// Run: node --experimental-strip-types tools/check-signal.ts
import { dominantPeriod, findPeaks } from "../src/imaging/signal.ts";

const LENGTH = 1000;

/** Build a line profile: a Gaussian bump at each grid-line position. */
function makeProfile(linePositions: number[], sigma = 4): Float64Array {
  const p = new Float64Array(LENGTH);
  for (let x = 0; x < LENGTH; x++) {
    let v = 0;
    for (const pos of linePositions) {
      const d = x - pos;
      v += Math.exp(-(d * d) / (2 * sigma * sigma));
    }
    p[x] = v * 255;
  }
  return p;
}

function evenLines(cells: number): number[] {
  return Array.from({ length: cells + 1 }, (_, i) => Math.round((i * LENGTH) / cells));
}

let failures = 0;
function expect(name: string, cond: boolean, extra = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
  if (!cond) failures++;
}

// Case 1: 11 cells (10x10 content + 1 header band), uniform spacing.
{
  const lines = evenLines(11);
  const profile = makeProfile(lines);
  const { cycles, period } = dominantPeriod(profile, 7, 16);
  expect("11-cell FFT detects ~11 cycles", Math.round(cycles) === 11, `cycles=${cycles.toFixed(2)} period=${period.toFixed(1)}`);

  const peaks = findPeaks(profile, period * 0.5, 0.3);
  const interior = peaks.filter((p) => p > period * 0.4 && p < LENGTH - period * 0.4);
  expect("11-cell finds 10 interior peaks", interior.length === 10, `got ${interior.length}`);
}

// Case 2: plain 10 cells (no header captured), uniform spacing.
{
  const lines = evenLines(10);
  const profile = makeProfile(lines);
  const { cycles } = dominantPeriod(profile, 7, 16);
  expect("10-cell FFT detects ~10 cycles", Math.round(cycles) === 10, `cycles=${cycles.toFixed(2)}`);
}

// Case 3: non-uniform — a tall header row (first band 1.6x), rest uniform.
{
  const headerH = 140;
  const rest = (LENGTH - headerH) / 10;
  const lines = [0, headerH];
  for (let i = 1; i <= 10; i++) lines.push(Math.round(headerH + i * rest));
  const profile = makeProfile(lines);
  const { period } = dominantPeriod(profile, 7, 16);
  const peaks = findPeaks(profile, period * 0.4, 0.3);
  const interior = peaks.filter((p) => p > 20 && p < LENGTH - 20);
  // 11 interior dividers (between 12 lines, minus the 2 borders).
  expect("non-uniform finds all interior dividers", interior.length >= 10, `got ${interior.length}`);
}

console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
