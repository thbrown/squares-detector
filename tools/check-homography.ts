// Run: node --experimental-strip-types tools/check-homography.ts
import { computeHomography, applyHomography, type Point } from "../src/imaging/homography.ts";

let failures = 0;
function expect(name: string, cond: boolean, extra = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
  if (!cond) failures++;
}
const close = (a: Point, b: Point, eps = 1e-6) =>
  Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps;

const square: Point[] = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
];

// 1: maps the four corners exactly onto an arbitrary (perspective) quad.
{
  const quad: Point[] = [
    { x: 12, y: 8 },
    { x: 190, y: 30 },
    { x: 205, y: 220 },
    { x: 5, y: 180 },
  ];
  const h = computeHomography(square, quad);
  const ok = square.every((p, i) => close(applyHomography(h, p), quad[i], 1e-4));
  expect("corners map exactly to target quad", ok);
}

// 2: identity mapping leaves points unchanged.
{
  const h = computeHomography(square, square);
  const p = { x: 37, y: 61 };
  expect("identity homography is a no-op", close(applyHomography(h, p), p, 1e-4));
}

// 3: a point inside maps consistently both directions (round trip).
{
  const quad: Point[] = [
    { x: 20, y: 10 },
    { x: 300, y: 40 },
    { x: 280, y: 260 },
    { x: 10, y: 240 },
  ];
  const fwd = computeHomography(square, quad);
  const inv = computeHomography(quad, square);
  const p = { x: 55, y: 70 };
  const round = applyHomography(inv, applyHomography(fwd, p));
  expect("forward then inverse returns the point", close(round, p, 1e-3),
    `got ${round.x.toFixed(3)},${round.y.toFixed(3)}`);
}

console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
