import JSZip from "jszip";
import { saveAs } from "file-saver";
import type { Cell, DetectionResult } from "./imaging/types";

export type TextMap = Record<string, string>;

export function cellKey(gridRow: number, gridCol: number): string {
  return `${gridRow}-${gridCol}`;
}

/** Content cells (headers excluded) with any user edits applied. */
function contentCells(result: DetectionResult, texts: TextMap): Cell[] {
  return result.cells
    .filter((c) => !c.isHeader)
    .map((c) => ({ ...c, text: texts[cellKey(c.gridRow, c.gridCol)] ?? c.text }));
}

function download(content: string, type: string, filename: string): void {
  saveAs(new Blob([content], { type }), filename);
}

export function exportJson(result: DetectionResult, texts: TextMap): void {
  const payload = {
    rows: result.contentRows,
    cols: result.contentCols,
    hasHeaders: result.hasHeaders,
    colNumbers: result.colNumbers,
    rowNumbers: result.rowNumbers,
    squares: contentCells(result, texts).map((c) => ({
      gridRow: c.gridRow,
      gridCol: c.gridCol,
      colNumber: c.colNumber,
      rowNumber: c.rowNumber,
      text: c.text,
    })),
  };
  download(JSON.stringify(payload, null, 2), "application/json", "squares.json");
}

function csvEscape(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function exportCsv(result: DetectionResult, texts: TextMap): void {
  const header = "gridRow,gridCol,colNumber,rowNumber,text";
  const rows = contentCells(result, texts).map((c) =>
    [c.gridRow, c.gridCol, c.colNumber ?? "", c.rowNumber ?? "", csvEscape(c.text)].join(","),
  );
  download([header, ...rows].join("\n"), "text/csv", "squares.csv");
}

export async function exportZip(result: DetectionResult, texts: TextMap): Promise<void> {
  const zip = new JSZip();
  const cells = contentCells(result, texts);
  const imgFolder = zip.folder("cells")!;

  for (const c of cells) {
    // Name by the square's numbers when known, else by grid position.
    const label =
      c.colNumber !== null && c.rowNumber !== null
        ? `col${c.colNumber}_row${c.rowNumber}`
        : `r${c.gridRow}_c${c.gridCol}`;
    const base64 = c.imageUrl.split(",")[1];
    imgFolder.file(`${label}.png`, base64, { base64: true });
  }

  const header = "gridRow,gridCol,colNumber,rowNumber,text";
  const csvRows = cells.map((c) =>
    [c.gridRow, c.gridCol, c.colNumber ?? "", c.rowNumber ?? "", csvEscape(c.text)].join(","),
  );
  zip.file("squares.csv", [header, ...csvRows].join("\n"));
  if (result.warpedUrl) {
    zip.file("rectified.png", result.warpedUrl.split(",")[1], { base64: true });
  }

  const blob = await zip.generateAsync({ type: "blob" });
  saveAs(blob, "squares.zip");
}
