import { createWorker } from "tesseract.js";

export interface OcrProgress {
  status: string;
  progress: number;
}

export interface OcrResult {
  text: string;
  confidence: number;
}

type TesseractWorker = Awaited<ReturnType<typeof createWorker>>;
let workerPromise: Promise<TesseractWorker> | undefined;
let progressHandler: ((progress: OcrProgress) => void) | undefined;

async function getWorker(): Promise<TesseractWorker> {
  if (!workerPromise) {
    workerPromise = createWorker("rus", undefined, {
      workerPath: `${import.meta.env.BASE_URL}tesseract/worker.min.js`,
      corePath: `${import.meta.env.BASE_URL}tesseract/core`,
      langPath: `${import.meta.env.BASE_URL}tessdata`,
      gzip: true,
      logger: (message) => progressHandler?.({
        status: message.status,
        progress: typeof message.progress === "number" ? message.progress : 0,
      }),
    }).catch((error) => {
      workerPromise = undefined;
      throw error;
    });
  }
  return workerPromise;
}

export async function recognizeRussianText(
  image: Blob,
  onProgress?: (progress: OcrProgress) => void,
): Promise<OcrResult> {
  progressHandler = onProgress;
  try {
    const worker = await getWorker();
    const result = await worker.recognize(image);
    return {
      text: result.data.text,
      confidence: result.data.confidence,
    };
  } finally {
    progressHandler = undefined;
  }
}

export async function stopOcrWorker(): Promise<void> {
  if (!workerPromise) return;
  const worker = await workerPromise;
  await worker.terminate();
  workerPromise = undefined;
}