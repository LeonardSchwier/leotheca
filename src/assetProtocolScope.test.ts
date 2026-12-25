import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const root = path.resolve(__dirname, "..");
const read = (...segments: string[]) =>
  fs.readFileSync(path.join(root, ...segments), "utf8");

interface TauriConf {
  app: { security: { csp: string; assetProtocol?: unknown } };
}

const conf = JSON.parse(read("src-tauri", "tauri.conf.json")) as TauriConf;
const windowsConf = JSON.parse(
  read("src-tauri", "tauri.windows.conf.json"),
) as TauriConf;

describe("workspace file protocol (audit S-1)", () => {
  it("leaves the built-in asset protocol off, because its scope never forgets a forbidden folder", () => {
    expect(conf.app.security.assetProtocol).toBeUndefined();
    expect(windowsConf.app.security.assetProtocol).toBeUndefined();
    expect(read("src-tauri", "Cargo.toml")).not.toContain("protocol-asset");
  });

  it("answers the asset scheme with the handler that checks the active root", () => {
    expect(read("src-tauri", "src", "lib.rs")).toMatch(
      /register_asynchronous_uri_scheme_protocol\(\s*workspace_files::SCHEME,\s*workspace_files::handle/,
    );
  });

  it("differs on Windows only in how the webview spells the same scheme", () => {
    expect(windowsConf.app.security.csp).toBe(
      conf.app.security.csp.replaceAll(" asset:", " http://asset.localhost"),
    );
  });

  it("allows images from both spellings in the page policy", () => {
    expect(read("index.html")).toContain(
      "img-src 'self' asset: http://asset.localhost data: blob:;",
    );
  });
});
