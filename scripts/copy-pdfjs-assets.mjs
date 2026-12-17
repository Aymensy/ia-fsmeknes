// Copies the self-hosted PDF.js runtime assets from node_modules into public/
// so the viewer works offline, with zero CDN and a strict CSP (worker-src 'self').
// Runs automatically before `next build` (prebuild) and after `npm install`.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = join(root, "node_modules", "pdfjs-dist");
const pub = join(root, "public");

if (!existsSync(pkg)) {
  console.warn("[copy-pdfjs-assets] pdfjs-dist not installed — skipping");
  process.exit(0);
}

// Legacy build = broadest mobile support (older iOS Safari / Android WebView).
// The worker MUST match the library build imported by the viewer.
cpSync(
  join(pkg, "legacy", "build", "pdf.worker.min.mjs"),
  join(pub, "pdf.worker.min.mjs")
);

const target = join(pub, "pdfjs");
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });

// Character maps (CJK / non-embedded encodings) and standard font data
cpSync(join(pkg, "cmaps"), join(target, "cmaps"), { recursive: true });
cpSync(join(pkg, "standard_fonts"), join(target, "standard_fonts"), {
  recursive: true,
});

// Pure-JS image decoder fallbacks (JPX / JBIG2) — used because the viewer runs
// with useWasm:false so no 'wasm-unsafe-eval' is needed in the CSP.
mkdirSync(join(target, "wasm"), { recursive: true });
for (const file of readdirSync(join(pkg, "wasm"))) {
  if (file.endsWith("_nowasm_fallback.js")) {
    cpSync(join(pkg, "wasm", file), join(target, "wasm", file));
  }
}

console.log("[copy-pdfjs-assets] PDF.js worker + assets copied to public/");
