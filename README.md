# Squares Detector

A fully client-side web app that extracts a **Super-Bowl-style squares grid**
from an uploaded image or a phone-camera photo:

- straightens the grid (perspective correction),
- splits it into cells,
- reads the **header numbers** (0–9) automatically,
- produces a **cropped sub-image of every square's contents** plus a best-effort
  text transcription, and
- exports the result as **JSON**, **CSV**, or a **ZIP** of per-cell PNGs.

Everything runs in the browser — no backend, no upload of your image anywhere.
(OCR fetches its model files from the Tesseract CDN on first use; see
*Limitations*.)

## How it works

The grid is located the same way photo-Sudoku solvers do, with FFT used where it
is genuinely strong:

1. **Preprocess** — downscale, grayscale, adaptive (local) threshold so uneven
   lighting and thick/thin lines binarize cleanly. (`src/imaging/preprocess.ts`)
2. **Locate the grid** — largest convex 4-point contour = the grid border;
   morphology line-mask bounding box as a borderless-grid fallback.
   (`src/imaging/detectGrid.ts`)
3. **Rectify** — perspective-warp the four corners to a fixed square so the grid
   is axis-aligned. (`src/imaging/rectify.ts`)
4. **Segment cells** — morphology extracts horizontal/vertical line masks; their
   1-D projection profiles are analyzed with an **FFT** to find the cell *count*
   (the dominant periodicity), and **peak detection** to find exact interior
   line positions. (`src/imaging/signal.ts`, `src/imaging/segment.ts`)
5. **Crop + OCR** — each cell is cropped (inset to drop the grid lines);
   Tesseract reads the header band as digits and the content cells as free text.
   (`src/ocr/recognize.ts`, `src/imaging/pipeline.ts`)

### Why FFT here and not as the primary detector
On a raw, angled photo the grid spacing is non-uniform (perspective), which
smears FFT peaks — so FFT is a poor *localizer*. But **after** rectification the
line profile is cleanly periodic, and the FFT gives a robust estimate of how
many cells there are. Morphology + contour detection does the localization;
Hough/RANSAC-style line fitting is unnecessary once the quad + profiles are in
hand.

## Develop

```bash
npm install
npm run dev      # http://localhost:5173  (camera needs https or localhost)
npm run build    # type-checks, then builds to /docs for GitHub Pages
```

Sample images for testing without a camera are in `public/samples/`
(`printed-grid.png`, `angled-grid.png`).

Verify the segmentation math headlessly:

```bash
node --experimental-strip-types tools/check-signal.ts
```

## Limitations / follow-ups

- **Handwriting transcription is best-effort.** Header digits read reliably;
  handwritten initials often won't. The crop image is the source of truth — fix
  any wrong text inline in the results grid before exporting.
- **Detection is fully automatic** with no manual corner adjustment. Very messy
  or steeply-angled photos may fail with a "could not detect a grid" message;
  retake flatter and well-lit. Adding a draggable-corner assist is the highest-
  leverage future upgrade.
- **OCR model files** are fetched from the Tesseract CDN on first run; self-host
  them under `public/` for true offline use.
- OCR runs one cell at a time, so a full 10×10 board takes a little while.
