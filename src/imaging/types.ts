// Shared types for the detection pipeline.

/** A single segmented cell from the rectified grid. */
export interface Cell {
  /** Row index within the full detected grid (0 = top, includes any header row). */
  gridRow: number;
  /** Column index within the full detected grid (0 = left, includes any header col). */
  gridCol: number;
  /** Cell bounds in rectified-image pixel coordinates. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** PNG data URL of the cropped cell content (always present). */
  imageUrl: string;
  /** Best-effort OCR transcription of the cell contents. */
  text: string;
  /** True when this cell is part of the header row/column (holds a 0-9 digit). */
  isHeader: boolean;
  /**
   * For a content square: the column's header digit and the row's header digit
   * (the two numbers that identify the square). null when headers were not found.
   */
  colNumber: number | null;
  rowNumber: number | null;
}

/** Full result of running the pipeline on one image. */
export interface DetectionResult {
  /** PNG data URL of the rectified (perspective-corrected) grid. */
  warpedUrl: string;
  /** Number of content rows (header row excluded). */
  contentRows: number;
  /** Number of content cols (header col excluded). */
  contentCols: number;
  /** Whether a header row + column of digits was detected. */
  hasHeaders: boolean;
  /** Header digit for each content column (left-to-right); null where unreadable. */
  colNumbers: (number | null)[];
  /** Header digit for each content row (top-to-bottom); null where unreadable. */
  rowNumbers: (number | null)[];
  /** All cells (headers + content), row-major over the full detected grid. */
  cells: Cell[];
  /** Detected full-grid dimensions (including headers). */
  gridRows: number;
  gridCols: number;
  /** True if perspective correction (a 4-corner quad) was applied. */
  rectified: boolean;
}

/** Pipeline stages, surfaced to the UI for progress reporting. */
export type Stage =
  | "loading-opencv"
  | "preprocess"
  | "detect-grid"
  | "rectify"
  | "segment"
  | "crop"
  | "ocr-headers"
  | "ocr-content"
  | "done";

export type ProgressFn = (stage: Stage, detail?: string) => void;

/** Thrown when no grid could be located in the image. */
export class GridNotFoundError extends Error {
  constructor(message = "Could not detect a grid in this image.") {
    super(message);
    this.name = "GridNotFoundError";
  }
}
