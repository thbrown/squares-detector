import { loadOpenCV } from "./opencv";
import { preprocess } from "./preprocess";
import { detectQuad, gridBoundingBox } from "./detectGrid";
import { rectify } from "./rectify";
import { segment } from "./segment";
import { matToCanvas, cropCanvas } from "./canvas";
import { initOCR, recognizeDigit, recognizeText, terminateOCR } from "../ocr/recognize";
import { GridNotFoundError } from "./types";
import type { Cell, DetectionResult, ProgressFn } from "./types";

// Fraction of a cell trimmed off each edge before cropping, to drop the grid
// lines from the cell content.
const INSET = 0.1;
// Upscale factor for cell crops (sharper thumbnails + better OCR).
const CROP_SCALE = 2;
// Minimum fraction of header candidates that must read as digits to conclude a
// header row/column is present.
const HEADER_DIGIT_RATE = 0.4;

/**
 * Run the full detect -> rectify -> segment -> OCR pipeline on one image.
 * Throws GridNotFoundError when no usable grid is located.
 */
export async function processImage(
  imageData: ImageData,
  onProgress: ProgressFn = () => {},
): Promise<DetectionResult> {
  onProgress("loading-opencv");
  const cv = await loadOpenCV();
  void initOCR(); // warm the OCR worker in the background

  const src = cv.matFromImageData(imageData);
  const mats: Array<{ delete(): void }> = [src];
  const cleanup = () => mats.forEach((m) => m.delete());

  try {
    onProgress("preprocess");
    const pre = preprocess(cv, src);
    mats.push(pre.color, pre.gray, pre.binary);

    onProgress("detect-grid");
    let quad = detectQuad(cv, pre.binary);
    let rectified = true;
    if (!quad) {
      quad = gridBoundingBox(cv, pre.binary);
      rectified = false; // axis-aligned crop, no true perspective correction
    }
    if (!quad) throw new GridNotFoundError();

    onProgress("rectify");
    const warp = rectify(cv, pre.color, quad);
    mats.push(warp.color, warp.binary);

    onProgress("segment");
    const seg = segment(cv, warp.binary);
    const gridRows = seg.yLines.length - 1;
    const gridCols = seg.xLines.length - 1;
    if (gridRows < 2 || gridCols < 2) throw new GridNotFoundError();

    // Render the rectified grid once; crop cells from this canvas.
    onProgress("crop");
    const warpCanvas = matToCanvas(cv, warp.color);
    const warpedUrl = warpCanvas.toDataURL("image/png");

    interface RawCell {
      gridRow: number;
      gridCol: number;
      x: number;
      y: number;
      w: number;
      h: number;
      canvas: HTMLCanvasElement;
    }
    const raw: RawCell[] = [];
    for (let i = 0; i < gridRows; i++) {
      for (let j = 0; j < gridCols; j++) {
        const x0 = seg.xLines[j];
        const x1 = seg.xLines[j + 1];
        const y0 = seg.yLines[i];
        const y1 = seg.yLines[i + 1];
        const w = x1 - x0;
        const h = y1 - y0;
        const mx = w * INSET;
        const my = h * INSET;
        const canvas = cropCanvas(
          warpCanvas,
          x0 + mx,
          y0 + my,
          Math.max(1, w - 2 * mx),
          Math.max(1, h - 2 * my),
          CROP_SCALE,
        );
        raw.push({ gridRow: i, gridCol: j, x: x0, y: y0, w, h, canvas });
      }
    }

    // --- Header detection: OCR the top row + left column as digit candidates.
    onProgress("ocr-headers");
    const at = (r: number, c: number) => raw[r * gridCols + c];

    const topRowDigits: (number | null)[] = [];
    for (let j = 1; j < gridCols; j++) {
      topRowDigits.push(await recognizeDigit(at(0, j).canvas));
    }
    const leftColDigits: (number | null)[] = [];
    for (let i = 1; i < gridRows; i++) {
      leftColDigits.push(await recognizeDigit(at(i, 0).canvas));
    }

    const candidates = [...topRowDigits, ...leftColDigits];
    const readable = candidates.filter((d) => d !== null).length;
    const hasHeaders =
      gridRows >= 3 &&
      gridCols >= 3 &&
      candidates.length > 0 &&
      readable / candidates.length >= HEADER_DIGIT_RATE;

    const colNumbers = hasHeaders ? topRowDigits : [];
    const rowNumbers = hasHeaders ? leftColDigits : [];
    const headerRow = hasHeaders ? 0 : -1;
    const headerCol = hasHeaders ? 0 : -1;

    // --- Content OCR (best effort).
    onProgress("ocr-content");
    const cells: Cell[] = [];
    for (const rc of raw) {
      const isHeader =
        hasHeaders && (rc.gridRow === headerRow || rc.gridCol === headerCol);
      let text = "";
      let colNumber: number | null = null;
      let rowNumber: number | null = null;

      if (isHeader) {
        // Reuse the digit reading we already computed for the header bands.
        if (rc.gridRow === 0 && rc.gridCol >= 1) text = strOrEmpty(topRowDigits[rc.gridCol - 1]);
        else if (rc.gridCol === 0 && rc.gridRow >= 1) text = strOrEmpty(leftColDigits[rc.gridRow - 1]);
      } else {
        text = await recognizeText(rc.canvas);
        if (hasHeaders) {
          colNumber = colNumbers[rc.gridCol - 1] ?? null;
          rowNumber = rowNumbers[rc.gridRow - 1] ?? null;
        }
      }

      cells.push({
        gridRow: rc.gridRow,
        gridCol: rc.gridCol,
        x: rc.x,
        y: rc.y,
        w: rc.w,
        h: rc.h,
        imageUrl: rc.canvas.toDataURL("image/png"),
        text,
        isHeader,
        colNumber,
        rowNumber,
      });
    }

    onProgress("done");
    return {
      warpedUrl,
      gridRows,
      gridCols,
      contentRows: hasHeaders ? gridRows - 1 : gridRows,
      contentCols: hasHeaders ? gridCols - 1 : gridCols,
      hasHeaders,
      colNumbers,
      rowNumbers,
      cells,
      rectified,
    };
  } finally {
    cleanup();
    void terminateOCR();
  }
}

function strOrEmpty(n: number | null): string {
  return n === null ? "" : String(n);
}
