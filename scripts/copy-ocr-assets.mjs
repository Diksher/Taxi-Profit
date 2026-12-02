import { cpSync, copyFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";

const root = process.cwd();
const workerSource = join(root, "node_modules", "tesseract.js", "dist", "worker.min.js");
const coreSource = join(root, "node_modules", "tesseract.js-core");
const languageSource = join(root, "node_modules", "@tesseract.js-data", "rus", "4.0.0_best_int", "rus.traineddata.gz");
const workerTarget = join(root, "public", "tesseract", "worker.min.js");
const coreTarget = join(root, "public", "tesseract", "core");
const languageTarget = join(root, "public", "tessdata", "rus.traineddata.gz");

for (const path of [workerSource, coreSource, languageSource]) {
  if (!existsSync(path)) throw new Error(`Missing local OCR asset: ${path}`);
}

mkdirSync(dirname(workerTarget), { recursive: true });
mkdirSync(dirname(languageTarget), { recursive: true });
copyFileSync(workerSource, workerTarget);
cpSync(coreSource, coreTarget, { recursive: true });
copyFileSync(languageSource, languageTarget);

console.log("Taxi Profit: local Russian OCR assets copied into public/");
