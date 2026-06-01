import type { DetectionResult } from "../imaging/types";
import { exportCsv, exportJson, exportZip, type TextMap } from "../export";

interface Props {
  result: DetectionResult;
  texts: TextMap;
}

export default function ExportBar({ result, texts }: Props) {
  return (
    <div className="export-bar">
      <button onClick={() => exportJson(result, texts)}>Export JSON</button>
      <button onClick={() => exportCsv(result, texts)}>Export CSV</button>
      <button onClick={() => void exportZip(result, texts)}>Export ZIP (crops)</button>
    </div>
  );
}
