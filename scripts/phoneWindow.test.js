import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("desktop window size", () => {
  it("allows portrait mode without changing the initial size or minimum height", () => {
    const config = JSON.parse(
      readFileSync("src-tauri/tauri.conf.json", "utf8"),
    );
    const main = config.app.windows.find(
      (window) => (window.label ?? "main") === "main",
    );
    expect(main).toMatchObject({
      width: 1200,
      height: 800,
      minWidth: 360,
      minHeight: 480,
    });
  });
});
