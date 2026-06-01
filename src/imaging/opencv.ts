import cv from "@techstark/opencv-js";

// @techstark/opencv-js loads a WASM module asynchronously after import. The
// `Mat` constructor only exists once the runtime is initialized, so we poll for
// it. This resolves once and is cached for the life of the page.
let ready: Promise<typeof cv> | null = null;

export function loadOpenCV(): Promise<typeof cv> {
  if (!ready) {
    ready = new Promise<typeof cv>((resolve) => {
      const check = () => {
        // `Mat` is undefined until the WASM runtime has finished initializing.
        if ((cv as unknown as { Mat?: unknown }).Mat) {
          resolve(cv);
        } else {
          setTimeout(check, 30);
        }
      };
      check();
    });
  }
  return ready;
}

export { cv };
