import { useState } from "react";
import Uploader from "./components/Uploader";
import ResultsGrid from "./components/ResultsGrid";
import ExportBar from "./components/ExportBar";
import { fileToImageData } from "./imaging/acquire";
import { processImage } from "./imaging/pipeline";
import { GridNotFoundError, type DetectionResult, type Stage } from "./imaging/types";
import { cellKey, type TextMap } from "./export";

const STAGE_LABELS: Record<Stage, string> = {
  "loading-opencv": "Loading vision engine…",
  preprocess: "Cleaning up the image…",
  "detect-grid": "Locating the grid…",
  rectify: "Straightening the grid…",
  segment: "Finding cell boundaries…",
  crop: "Cropping squares…",
  "ocr-headers": "Reading header numbers…",
  "ocr-content": "Reading square contents…",
  done: "Done",
};

export default function App() {
  const [stage, setStage] = useState<Stage | null>(null);
  const [result, setResult] = useState<DetectionResult | null>(null);
  const [texts, setTexts] = useState<TextMap>({});
  const [error, setError] = useState<string | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);

  const busy = stage !== null;

  async function handleFile(file: File) {
    setError(null);
    setResult(null);
    setTexts({});
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    setSourceUrl(URL.createObjectURL(file));

    try {
      const imageData = await fileToImageData(file);
      const res = await processImage(imageData, (s) => setStage(s));
      const initialTexts: TextMap = {};
      for (const c of res.cells) {
        if (!c.isHeader) initialTexts[cellKey(c.gridRow, c.gridCol)] = c.text;
      }
      setTexts(initialTexts);
      setResult(res);
    } catch (e) {
      setError(
        e instanceof GridNotFoundError
          ? `${e.message} Try a flatter, well-lit photo where the whole grid is visible.`
          : `Something went wrong: ${(e as Error).message}`,
      );
    } finally {
      setStage(null);
    }
  }

  return (
    <div className="app">
      <header>
        <h1>Squares Detector</h1>
        <p>
          Upload or photograph a Super-Bowl-style squares grid. It will be
          straightened, split into cells, and the header numbers read
          automatically.
        </p>
      </header>

      <Uploader onSelect={handleFile} disabled={busy} />

      {busy && (
        <div className="status">
          <span className="spinner" /> {STAGE_LABELS[stage]}
        </div>
      )}

      {error && <div className="error">{error}</div>}

      {sourceUrl && !busy && (
        <details className="source">
          <summary>Source image</summary>
          <img src={sourceUrl} alt="source" />
        </details>
      )}

      {result && (
        <>
          <div className="summary">
            Detected a {result.contentRows}×{result.contentCols} grid
            {result.hasHeaders ? " with headers" : " (no headers found)"}
            {!result.rectified && " — perspective correction skipped (no border found)"}.
          </div>
          <ExportBar result={result} texts={texts} />
          <ResultsGrid
            result={result}
            texts={texts}
            onEdit={(key, value) => setTexts((t) => ({ ...t, [key]: value }))}
          />
        </>
      )}
    </div>
  );
}
