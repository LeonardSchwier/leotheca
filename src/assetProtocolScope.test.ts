import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const confPath = path.resolve(__dirname, "..", "src-tauri", "tauri.conf.json");

interface TauriConf {
  app?: {
    security?: {
      assetProtocol?: {
        enable?: boolean;
        scope?: unknown;
      };
    };
  };
}

function loadConfig(): TauriConf {
  return JSON.parse(fs.readFileSync(confPath, "utf8")) as TauriConf;
}

describe("tauri.conf.json — assetProtocol scope (audit S-1)", () => {
  it("asset protocol is enabled (required for local image/attachment rendering)", () => {
    const conf = loadConfig();
    expect(conf?.app?.security?.assetProtocol?.enable).toBe(true);
  });

  it("asset protocol scope is an array (not null, not a bare string)", () => {
    const conf = loadConfig();
    const scope = conf?.app?.security?.assetProtocol?.scope;
    expect(Array.isArray(scope)).toBe(true);
  });

  it("asset protocol scope is deny-by-default: the match-all `**` pattern is absent", () => {
    const conf = loadConfig();
    const rawScope = conf?.app?.security?.assetProtocol?.scope;
    expect(Array.isArray(rawScope)).toBe(true);
    const scope = rawScope as unknown[];

    for (const entry of scope) {
      expect(
        typeof entry,
        `scope entry must be a string, got ${typeof entry}`,
      ).toBe("string");
      const s = entry as string;
      expect(
        !["**", "**/*", "*", "/**", "/**/*"].includes(s),
        `scope entry "${s}" matches any absolute path: reintroduces S-1`,
      ).toBe(true);
    }
  });

  it("asset protocol scope does not grant $APPDATA or $HOME unconditionally", () => {
    const conf = loadConfig();
    const rawScope = conf?.app?.security?.assetProtocol?.scope;
    if (Array.isArray(rawScope)) {
      const scope = rawScope as unknown[];
      for (const entry of scope) {
        expect(typeof entry).toBe("string");
        const s = entry as string;
        expect(
          s,
          `static grant of "${s}" would bypass runtime workspace scoping`,
        ).not.toMatch(/^\$(APPDATA|HOME)\b/);
      }
    }
  });
});
