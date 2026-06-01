import { GLContext } from "../gl/context";
import { textureFromSource } from "../gl/texture";
import { warpPerspective, grayscale, adaptiveThreshold } from "../gl/ops";
import { readChannel, readImageData } from "../gl/readback";
import { preprocess } from "./preprocess";
import { detectQuadFromEdges, edgeBoundingBox } from "./hough";
import { computeHomography, orderCorners, toColumnMajor, type Point } from "./homography";
import { segment } from "./segment";
import { cropCanvas, imageDataToCanvas } from "./canvas";
import { initOCR, recognizeDigit, recognizeText, terminateOCR } from "../ocr/recognize";
import { GridNotFoundError } from "./types";
import type { Cell, DetectionResult, ProgressFn } from "./types";

// One WebGL2 context reused across images (programs stay cached; avoids the
// browser's live-context limit). Created lazily so the WebGL2 check surfaces as
// a clear error at the first run rather than at module load.
let glCtx: GLContext | null = null;
function getGL(): GLContext {
  if (!glCtx) glCtx = new GLContext();
  return glCtx;
}

const WARP_SIZE = 1000;
// Fraction of a cell trimmed off each edge before cropping (drops grid lines).
const INSET = 0.1;
// Upscale factor for cell crops (sharper thumbnails + better OCR).
const CROP_SCALE = 2;
// Minimum fraction of header candidates that must read as digits to conclude a
// header row/column is present.
const HEADER_DIGIT_RATE = 0.4;

/**
 * Run the full WebGL detect -> rectify -> segment -> OCR pipeline on one image.
 * Throws GridNotFoundError when no usable grid is located.
 */
export async function processImage(
  imageData: ImageData,
  onProgress: ProgressFn = () => {},
): Promise<DetectionResult> {
  onProgress("init");
  const ctx = getGL(); // throws a clear error if WebGL2 is unavailable
  void initOCR(); // warm the OCR worker in the background
  const disposables: Array<{ delete(): void }> = [];

  try {
    const src = textureFromSource(ctx.gl, imageData, imageData.width, imageData.height);
    disposables.push({ delete: () => ctx.gl.deleteTexture(src.texture) });

    onProgress("preprocess");
    const pre = preprocess(ctx, src);
    disposables.push(pre.colorSmall, pre.edge);

    onProgress("detect-lines");
    const edgeArr = readChannel(ctx, pre.edge);
    let quad = detectQuadFromEdges(edgeArr, pre.width, pre.height);
    let rectified = true;
    if (!quad) {
      quad = edgeBoundingBox(edgeArr, pre.width, pre.height);
      rectified = false; // axis-aligned crop only, no perspective correction
    }
    if (!quad) throw new GridNotFoundError();
    const corners = orderCorners(quad);

    onProgress("rectify");
    const square: Point[] = [
      { x: 0, y: 0 },
      { x: WARP_SIZE, y: 0 },
      { x: WARP_SIZE, y: WARP_SIZE },
      { x: 0, y: WARP_SIZE },
    ];
    // Homography maps a destination (square) pixel to a source pixel.
    const h = toColumnMajor(computeHomography(square, corners));
    const warpedColor = warpPerspective(ctx, pre.colorSmall, h, WARP_SIZE);
    const warpedGray = grayscale(ctx, warpedColor);
    const warpedBin = adaptiveThreshold(ctx, warpedGray, 16, 0.04);
    disposables.push(warpedColor, warpedGray, warpedBin);

    const binArr = readChannel(ctx, warpedBin);

    onProgress("segment");
    const seg = segment(binArr, WARP_SIZE, WARP_SIZE);
    const gridRows = seg.yLines.length - 1;
    const gridCols = seg.xLines.length - 1;
    if (gridRows < 2 || gridCols < 2) throw new GridNotFoundError();

    onProgress("crop");
    const warpCanvas = imageDataToCanvas(readImageData(ctx, warpedColor));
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
        const ht = y1 - y0;
        const mx = w * INSET;
        const my = ht * INSET;
        const canvas = cropCanvas(
          warpCanvas,
          x0 + mx,
          y0 + my,
          Math.max(1, w - 2 * mx),
          Math.max(1, ht - 2 * my),
          CROP_SCALE,
        );
        raw.push({ gridRow: i, gridCol: j, x: x0, y: y0, w, h: ht, canvas });
      }
    }

    // --- Header detection: OCR the top row + left column as digit candidates.
    onProgress("ocr-headers");
    const at = (r: number, c: number) => raw[r * gridCols + c];
    const topRowDigits: (number | null)[] = [];
    for (let j = 1; j < gridCols; j++) topRowDigits.push(await recognizeDigit(at(0, j).canvas));
    const leftColDigits: (number | null)[] = [];
    for (let i = 1; i < gridRows; i++) leftColDigits.push(await recognizeDigit(at(i, 0).canvas));

    const candidates = [...topRowDigits, ...leftColDigits];
    const readable = candidates.filter((d) => d !== null).length;
    const hasHeaders =
      gridRows >= 3 &&
      gridCols >= 3 &&
      candidates.length > 0 &&
      readable / candidates.length >= HEADER_DIGIT_RATE;

    const colNumbers = hasHeaders ? topRowDigits : [];
    const rowNumbers = hasHeaders ? leftColDigits : [];

    // --- Content OCR (best effort).
    onProgress("ocr-content");
    const cells: Cell[] = [];
    for (const rc of raw) {
      const isHeader = hasHeaders && (rc.gridRow === 0 || rc.gridCol === 0);
      let text = "";
      let colNumber: number | null = null;
      let rowNumber: number | null = null;

      if (isHeader) {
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
    disposables.forEach((d) => d.delete());
    void terminateOCR();
  }
}

function strOrEmpty(n: number | null): string {
  return n === null ? "" : String(n);
}
