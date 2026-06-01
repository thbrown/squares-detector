// Run: node --experimental-strip-types tools/check-hough.ts
import { detectQuadFromEdges, edgeBoundingBox } from "../src/imaging/hough.ts";
import type { Point } from "../src/imaging/homography.ts";

let failures = 0;
function expect(name: string, cond: boolean, extra = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
  if (!cond) failures++;
}

const W = 500;
const H = 500;

/** Draw a thick straight line of edge pixels between two endpoints. */
function drawLine(edge: Uint8Array, x0: number, y0: number, x1: number, y1: number) {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) * 2;
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / steps);
    const y = Math.round(y0 + ((y1 - y0) * i) / steps);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx >= 0 && xx < W && yy >= 0 && yy < H) edge[yy * W + xx] = 255;
      }
    }
  }
}

function near(a: Point, b: Point, eps = 6) {
  return Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps;
}

// Rectangle border (slightly inset) — the four outer lines.
{
  const edge = new Uint8Array(W * H);
  const c = { tl: { x: 60, y: 90 }, tr: { x: 440, y: 90 }, br: { x: 440, y: 410 }, bl: { x: 60, y: 410 } };
  drawLine(edge, c.tl.x, c.tl.y, c.tr.x, c.tr.y);
  drawLine(edge, c.tr.x, c.tr.y, c.br.x, c.br.y);
  drawLine(edge, c.br.x, c.br.y, c.bl.x, c.bl.y);
  drawLine(edge, c.bl.x, c.bl.y, c.tl.x, c.tl.y);

  const quad = detectQuadFromEdges(edge, W, H);
  if (!quad) {
    expect("axis-aligned rectangle detected", false, "null");
  } else {
    const [tl, tr, br, bl] = quad;
    expect("rect TL", near(tl, c.tl), `${tl.x.toFixed(0)},${tl.y.toFixed(0)}`);
    expect("rect TR", near(tr, c.tr), `${tr.x.toFixed(0)},${tr.y.toFixed(0)}`);
    expect("rect BR", near(br, c.br), `${br.x.toFixed(0)},${br.y.toFixed(0)}`);
    expect("rect BL", near(bl, c.bl), `${bl.x.toFixed(0)},${bl.y.toFixed(0)}`);
  }
}

// Rotated quad (perspective-ish) — exercises non-axis-aligned line angles.
{
  const edge = new Uint8Array(W * H);
  const c = { tl: { x: 90, y: 70 }, tr: { x: 430, y: 120 }, br: { x: 400, y: 430 }, bl: { x: 70, y: 380 } };
  drawLine(edge, c.tl.x, c.tl.y, c.tr.x, c.tr.y);
  drawLine(edge, c.tr.x, c.tr.y, c.br.x, c.br.y);
  drawLine(edge, c.br.x, c.br.y, c.bl.x, c.bl.y);
  drawLine(edge, c.bl.x, c.bl.y, c.tl.x, c.tl.y);

  const quad = detectQuadFromEdges(edge, W, H);
  if (!quad) {
    expect("rotated quad detected", false, "null");
  } else {
    const [tl, tr, br, bl] = quad;
    expect("quad TL", near(tl, c.tl, 10), `${tl.x.toFixed(0)},${tl.y.toFixed(0)}`);
    expect("quad TR", near(tr, c.tr, 10), `${tr.x.toFixed(0)},${tr.y.toFixed(0)}`);
    expect("quad BR", near(br, c.br, 10), `${br.x.toFixed(0)},${br.y.toFixed(0)}`);
    expect("quad BL", near(bl, c.bl, 10), `${bl.x.toFixed(0)},${bl.y.toFixed(0)}`);
  }
}

// Fallback bounding box.
{
  const edge = new Uint8Array(W * H);
  for (let x = 100; x < 400; x++) {
    edge[120 * W + x] = 255;
    edge[350 * W + x] = 255;
  }
  const bb = edgeBoundingBox(edge, W, H);
  expect("bounding-box fallback", !!bb && near(bb[0], { x: 100, y: 120 }, 3));
}

console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
