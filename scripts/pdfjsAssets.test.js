import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const PARTS = ["cmaps", "iccs", "standard_fonts", "wasm"];

const filesIn = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort();

describe("vendored pdf.js assets", () => {
  it.each(PARTS)(
    "%s is the copy that the installed pdfjs-dist ships (run npm run sync-pdfjs)",
    (part) => {
      const vendored = `public/pdfjs/${part}`;
      const shipped = `node_modules/pdfjs-dist/${part}`;
      const names = filesIn(shipped);
      expect(names.length).toBeGreaterThan(0);
      expect(filesIn(vendored)).toEqual(names);
      const different = names.filter(
        (name) =>
          !readFileSync(`${vendored}/${name}`).equals(
            readFileSync(`${shipped}/${name}`),
          ),
      );
      expect(different).toEqual([]);
    },
  );
});
