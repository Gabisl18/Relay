// Copies the speech detector's files (lib/interrupt.ts) and the voice's program (lib/human-voice.ts) out of
// node_modules, so Relay serves them itself and doesn't load code from another site. Runs before "npm run dev" and "npm run build".
import { copyFileSync, cpSync, mkdirSync } from "node:fs";

mkdirSync("public/listen", { recursive: true });
for (const file of [
  "@ricky0123/vad-web/dist/silero_vad_v6.onnx",
  "@ricky0123/vad-web/dist/vad.worklet.bundle.min.js",
  "onnxruntime-web/dist/ort-wasm-simd-threaded.mjs",
  "onnxruntime-web/dist/ort-wasm-simd-threaded.wasm",
]) copyFileSync(`node_modules/${file}`, `public/listen/${file.split("/").at(-1)}`);
copyFileSync("scripts/listening-licenses.txt", "public/listen/LICENSES.txt");
cpSync("node_modules/phonon-tts", "public/phonon", { recursive: true, filter: (path) => !/\.d\.ts$|package\.json$|README/.test(path) });
