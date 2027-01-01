import { cpSync, rmSync } from "node:fs";

const PARTS = ["cmaps", "iccs", "standard_fonts", "wasm"];

for (const part of PARTS) {
  rmSync(`public/pdfjs/${part}`, { recursive: true, force: true });
  cpSync(`node_modules/pdfjs-dist/${part}`, `public/pdfjs/${part}`, {
    recursive: true,
  });
}
