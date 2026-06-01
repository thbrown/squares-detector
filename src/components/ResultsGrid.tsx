import type { DetectionResult } from "../imaging/types";
import { cellKey, type TextMap } from "../export";

interface Props {
  result: DetectionResult;
  texts: TextMap;
  onEdit: (key: string, value: string) => void;
}

/**
 * Render the detected grid as a table of cropped cell thumbnails. Header cells
 * (the 0-9 digits) are shown read-only; content cells show the crop plus an
 * editable text field so OCR mistakes can be corrected before export.
 */
export default function ResultsGrid({ result, texts, onEdit }: Props) {
  const { gridRows, gridCols, cells } = result;
  const byPos = new Map(cells.map((c) => [cellKey(c.gridRow, c.gridCol), c]));

  return (
    <table className="results-grid">
      <tbody>
        {Array.from({ length: gridRows }, (_, r) => (
          <tr key={r}>
            {Array.from({ length: gridCols }, (_, c) => {
              const cell = byPos.get(cellKey(r, c));
              if (!cell) return <td key={c} />;
              const key = cellKey(r, c);
              return (
                <td key={c} className={cell.isHeader ? "cell header" : "cell"}>
                  <img src={cell.imageUrl} alt="" loading="lazy" />
                  {cell.isHeader ? (
                    <span className="digit">{cell.text || "?"}</span>
                  ) : (
                    <input
                      type="text"
                      value={texts[key] ?? cell.text}
                      onChange={(e) => onEdit(key, e.target.value)}
                    />
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
