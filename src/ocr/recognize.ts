import { createWorker, PSM, type Worker } from "tesseract.js";

// A single reused Tesseract worker. Tesseract runs its own web worker + WASM
// internally, so OCR does not block the UI thread even though we call it from
// the main thread. (Core WASM + English traineddata are fetched from the
// Tesseract CDN on first use; self-hosting them under /public is a follow-up
// for true offline support.)
let workerPromise: Promise<Worker> | null = null;

type Mode = "digit" | "text";
let currentMode: Mode | null = null;

async function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = createWorker("eng");
  }
  return workerPromise;
}

/** Create/warm the worker ahead of time. */
export async function initOCR(): Promise<void> {
  await getWorker();
}

/**
 * Switch recognition mode. `digit` restricts to 0-9 single characters (for
 * header cells); `text` allows a free single line (for owner initials/names).
 * Setting parameters is relatively expensive, so callers batch by mode.
 */
export async function setMode(mode: Mode): Promise<void> {
  if (mode === currentMode) return;
  const worker = await getWorker();
  if (mode === "digit") {
    await worker.setParameters({
      tessedit_char_whitelist: "0123456789",
      tessedit_pageseg_mode: PSM.SINGLE_CHAR,
    });
  } else {
    await worker.setParameters({
      tessedit_char_whitelist: "",
      tessedit_pageseg_mode: PSM.SINGLE_LINE,
    });
  }
  currentMode = mode;
}

/** Recognize a single 0-9 digit; returns null if nothing readable. */
export async function recognizeDigit(canvas: HTMLCanvasElement): Promise<number | null> {
  await setMode("digit");
  const worker = await getWorker();
  const { data } = await worker.recognize(canvas);
  const digits = data.text.replace(/\D/g, "");
  return digits.length ? Number(digits[0]) : null;
}

/** Best-effort free-text recognition (owner initials/names). */
export async function recognizeText(canvas: HTMLCanvasElement): Promise<string> {
  await setMode("text");
  const worker = await getWorker();
  const { data } = await worker.recognize(canvas);
  return data.text.trim().replace(/\s+/g, " ");
}

export async function terminateOCR(): Promise<void> {
  if (workerPromise) {
    const worker = await workerPromise;
    await worker.terminate();
    workerPromise = null;
    currentMode = null;
  }
}
