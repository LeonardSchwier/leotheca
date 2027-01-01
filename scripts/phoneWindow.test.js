import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// A Linux phone in portrait is about 360 CSS pixels wide. The app has a compact
// layout below 720 px, so the window minimum must not keep it wider than that.
const PHONE_PORTRAIT_WIDTH = 360;

describe("desktop window size", () => {
  it("lets the window shrink to a phone in portrait", () => {
    const config = JSON.parse(
      readFileSync("src-tauri/tauri.conf.json", "utf8"),
    );
    for (const window of config.app.windows) {
      expect(window.minWidth).toBeLessThanOrEqual(PHONE_PORTRAIT_WIDTH);
    }
  });
});
