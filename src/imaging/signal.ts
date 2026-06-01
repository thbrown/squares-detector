// 1-D signal helpers used for grid-line segmentation.
//
// After the grid is rectified to a square, we project the detected line pixels
// onto each axis to get a profile that is strongly periodic (one bump per grid
// line). We then:
//   1. estimate the dominant period with an FFT  (FOURIER — used here, where the
//      signal is genuinely periodic, rather than on the raw distorted photo),
//   2. find the strongest peaks for phase/alignment,
//   3. snap to a regular lattice of that period so faint/missing lines are
//      filled in and noise peaks are rejected.

/** In-place iterative radix-2 Cooley-Tukey FFT. `re`/`im` length must be 2^k. */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  // Bit-reversal permutation.
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = i + k + len / 2;
        const tRe = re[b] * curRe - im[b] * curIm;
        const tIm = re[b] * curIm + im[b] * curRe;
        re[b] = re[a] - tRe;
        im[b] = im[a] - tIm;
        re[a] += tRe;
        im[a] += tIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/**
 * Estimate the dominant period (in samples) of a profile via its FFT magnitude
 * spectrum. Returns the period and the number of full cycles across the signal.
 * Searches cycle counts in [minCycles, maxCycles] for the strongest bin.
 */
export function dominantPeriod(
  profile: Float64Array,
  minCycles: number,
  maxCycles: number,
): { period: number; cycles: number } {
  const n = profile.length;
  const size = nextPow2(n);
  const re = new Float64Array(size);
  const im = new Float64Array(size);

  // Remove DC (mean) so the strong zero-frequency component doesn't dominate.
  let mean = 0;
  for (let i = 0; i < n; i++) mean += profile[i];
  mean /= n;
  for (let i = 0; i < n; i++) re[i] = profile[i] - mean;

  fft(re, im);

  let bestBin = minCycles;
  let bestMag = -1;
  const hi = Math.min(maxCycles, size / 2 - 1);
  for (let k = minCycles; k <= hi; k++) {
    const mag = re[k] * re[k] + im[k] * im[k];
    if (mag > bestMag) {
      bestMag = mag;
      bestBin = k;
    }
  }
  // Frequency bin k corresponds to k cycles over `size` samples; convert to the
  // real signal length n.
  const cycles = (bestBin * n) / size;
  return { period: n / cycles, cycles };
}

/**
 * Find local-maximum peaks in a profile that exceed `relThreshold` * max value,
 * enforcing a minimum spacing of `minDistance` samples (keeping the stronger of
 * any two peaks that are too close).
 */
export function findPeaks(
  profile: Float64Array,
  minDistance: number,
  relThreshold: number,
): number[] {
  const n = profile.length;
  let max = 0;
  for (let i = 0; i < n; i++) if (profile[i] > max) max = profile[i];
  const cutoff = max * relThreshold;

  const candidates: number[] = [];
  for (let i = 1; i < n - 1; i++) {
    if (
      profile[i] >= cutoff &&
      profile[i] >= profile[i - 1] &&
      profile[i] >= profile[i + 1]
    ) {
      candidates.push(i);
    }
  }

  // Greedy non-maximum suppression by strength.
  candidates.sort((a, b) => profile[b] - profile[a]);
  const kept: number[] = [];
  for (const c of candidates) {
    if (kept.every((k) => Math.abs(k - c) >= minDistance)) kept.push(c);
  }
  kept.sort((a, b) => a - b);
  return kept;
}
