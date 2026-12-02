import { cpSync, copyFileSync, mkdirSync, existsSync, readdirSync, writeFileSync } from "node:fs";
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
const coreAssets = readdirSync(coreTarget)
  .filter((name) => /\\.(?:js|wasm)$/.test(name))
  .map((name) => `/tesseract/core/${name}`);
writeFileSync(join(root, "public", "tesseract", "core-assets.json"), JSON.stringify(coreAssets));

console.log("Taxi Profit: local Russian OCR assets copied into public/");
