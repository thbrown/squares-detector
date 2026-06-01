# Squares Detector

A fully client-side web app that extracts a **Super-Bowl-style squares grid**
from an uploaded image or a phone-camera photo:

- straightens the grid (full 4-corner perspective correction),
- splits it into cells,
- reads the **header numbers** (0–9) automatically,
- produces a **cropped sub-image of every square's contents** plus a best-effort
  text transcription, and
- exports the result as **JSON**, **CSV**, or a **ZIP** of per-cell PNGs.

The computer-vision algorithms are **implemented from scratch and run on the GPU
via WebGL2** — no OpenCV, no WASM blob, no backend. (OCR uses Tesseract.js, which
fetches its model files from a CDN on first use; see *Limitations*.)

## How it works

Two layers:

- **`src/gl/` — a reusable, project-agnostic WebGL2 image-processing core.**
  Each op is `(ctx, inputTexture, params) => RenderTarget`, composable via
  render targets. Everything pixel-parallel happens here: `downscale`,
  `grayscale`, `gaussianBlur`, `boxBlur`, `sobelEdge`, `adaptiveThreshold`,
  `warpPerspective`. (`context.ts`, `texture.ts`, `shaders.ts`, `ops.ts`,
  `readback.ts`)
- **`src/imaging/` — CPU algorithms** for the inherently sequential steps:
  Hough line detection + grid-corner recovery (`hough.ts`), the 4-point
  homography solve (`homography.ts`), FFT + peak based cell segmentation
  (`signal.ts`, `segment.ts`).

Pipeline (`imaging/pipeline.ts`):

1. Upload → texture; **downscale → grayscale → blur → Sobel edge map** (GPU).
2. **Hough transform** on the edge map → peak lines; split into near-horizontal
   / near-vertical families; take the outermost of each = the 4 grid borders;
   intersect them → 4 corners. (Bounding-box fallback if corners aren't found.)
3. **Homography** from those corners → **GPU perspective warp** to a square.
4. **Segment**: longest-run line profiles of the rectified binary → **FFT** for
   the cell count + **peak detection** for exact divider positions.
5. **Crop** each cell; **Tesseract** reads header digits + cell contents.

### Why FFT lives where it does
On a raw angled photo the grid spacing is non-uniform (perspective), which
smears FFT peaks — so FFT is a poor *localizer*. Hough handles localization;
**after** rectification the line profile is cleanly periodic, and that's where
the FFT robustly recovers how many cells there are.

## Orientation note
Textures are uploaded with `UNPACK_FLIP_Y = true`, which makes every texture
(source and rendered) consistently store image-row 0 at the GL bottom origin, so
multi-pass rendering doesn't accumulate flips. `readback.ts` flips back to
top-left image space, so all CPU code works in normal coordinates;
`warpPerspective` applies the matching flips in its shader.

## Develop

```bash
npm install
npm run dev      # http://localhost:5173  (camera needs https or localhost)
npm run build    # type-checks, then builds to /docs for GitHub Pages
```

Sample images for testing without a camera are in `public/samples/`
(`printed-grid.png`, `angled-grid.png`).

Headless tests for the from-scratch math (no browser/GPU needed):

```bash
node --experimental-strip-types tools/check-signal.ts       # FFT + peak detection
node --experimental-strip-types tools/check-homography.ts   # 4-point homography
node --experimental-strip-types tools/check-hough.ts        # line + corner detection
```

(The WebGL ops can't be exercised headlessly; verify those in the browser with
the sample images.)

## Limitations / follow-ups

- **Hough border detection is the riskiest part.** The outermost strong lines
  are assumed to be the grid border; a prominent page/table edge could be picked
  instead. The bounding-box fallback keeps things usable when corner detection
  fails; thresholds may need tuning on real photos.
- **Handwriting transcription is best-effort.** Header digits read reliably;
  handwritten initials often won't. The crop image is the source of truth — fix
  any wrong text inline in the results grid before exporting.
- **OCR model files** are fetched from the Tesseract CDN on first run; self-host
  them under `public/` for true offline use.
- A draggable-corner manual assist would be the highest-leverage robustness
  upgrade if auto-detection underperforms.
