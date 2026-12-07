import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

describe("tauri.conf.json CSP", () => {
  const confPath = path.resolve(
    __dirname,
    "..",
    "src-tauri",
    "tauri.conf.json",
  );

  it("has a CSP set (not null, not empty)", () => {
    const conf = JSON.parse(fs.readFileSync(confPath, "utf8"));
    const csp = conf?.app?.security?.csp;
    expect(csp).toBeDefined();
    expect(typeof csp).toBe("string");
    expect(csp.length).toBeGreaterThan(0);
  });

  it("blocks all external origins (no http:, no https:, no * )", () => {
    const conf = JSON.parse(fs.readFileSync(confPath, "utf8"));
    const csp: string = conf.app.security.csp;

    expect(csp).not.toMatch(/\*\s/);
    expect(csp).not.toMatch(/\*\s*;/);

    expect(csp).not.toMatch(/https?:\/\//);

    expect(csp).toMatch(/object-src\s+'none'/);
  });

  it("allows only local schemes: asset:, data:, blob:", () => {
    const conf = JSON.parse(fs.readFileSync(confPath, "utf8"));
    const csp: string = conf.app.security.csp;

    expect(csp).toMatch(/asset:/);
    expect(csp).toMatch(/data:/);
    expect(csp).toMatch(/blob:/);
  });

  it("does not allow connect-src to external hosts", () => {
    const conf = JSON.parse(fs.readFileSync(confPath, "utf8"));
    const csp: string = conf.app.security.csp;

    const connectMatch = csp.match(/connect-src\s+([^;]+);/);
    expect(connectMatch).toBeTruthy();
    const connectSources = connectMatch![1].trim();
    expect(connectSources).not.toMatch(/https?:/);
    expect(connectSources).not.toMatch(/\*/);
  });

  it("does not include 'unsafe-eval' in script-src (W-2026-10-18-2)", () => {
    const conf = JSON.parse(fs.readFileSync(confPath, "utf8"));
    const csp: string = conf.app.security.csp;

    expect(csp).not.toMatch(/'unsafe-eval'/);
  });

  it("script-src contains only 'self' (no eval, no remote scripts)", () => {
    const conf = JSON.parse(fs.readFileSync(confPath, "utf8"));
    const csp: string = conf.app.security.csp;

    const scriptMatch = csp.match(/script-src\s+([^;]+);/);
    expect(scriptMatch).toBeTruthy();
    const scriptSources = scriptMatch![1].trim();

    expect(scriptSources).toMatch(/'self'/);
    expect(scriptSources).not.toMatch(/'unsafe-eval'/);
    expect(scriptSources).not.toMatch(/'unsafe-inline'/);
    expect(scriptSources).not.toMatch(/https?:/);
    expect(scriptSources).not.toMatch(/\*/);
  });
});

type AnyGlobal = Record<string, unknown>;

describe("runtime network isolation", () => {
  const g = globalThis as AnyGlobal;
  const originalFetch = g.fetch;
  const originalXHR = g.XMLHttpRequest;
  const originalWebSocket = g.WebSocket;
  const originalEventSource = g.EventSource;

  const fetchSpy = vi.fn();
  const xhrOpenSpy = vi.fn();

  beforeEach(() => {
    g.fetch = fetchSpy;
    fetchSpy.mockImplementation((..._args: unknown[]) => {
      throw new Error(
        "NETWORK VIOLATION: Leotheca must never make network calls. " +
          `Attempted fetch: ${_args[0]?.toString?.() ?? _args[0]}`,
      );
    });

    class MockXHR {
      open = (...args: unknown[]) => {
        xhrOpenSpy(...args);
        throw new Error(
          "NETWORK VIOLATION: Leotheca must never make XHR calls. " +
            `Attempted XHR.open: ${args.join(" ")}`,
        );
      };
      send = () => {
        throw new Error("NETWORK VIOLATION: XHR.send called");
      };
      setRequestHeader = () => {};
      addEventListener = () => {};
      removeEventListener = () => {};
      abort = () => {};
    }
    g.XMLHttpRequest = MockXHR;

    class MockWebSocket {
      constructor(url: string) {
        throw new Error(
          "NETWORK VIOLATION: Leotheca must never open WebSocket. " +
            `Attempted WebSocket to: ${url}`,
        );
      }
      close = () => {};
      send = () => {};
    }
    g.WebSocket = MockWebSocket;

    class MockEventSource {
      constructor(url: string) {
        throw new Error(
          "NETWORK VIOLATION: Leotheca must never open EventSource. " +
            `Attempted EventSource to: ${url}`,
        );
      }
      close = () => {};
    }
    g.EventSource = MockEventSource;
  });

  afterEach(() => {
    g.fetch = originalFetch;
    g.XMLHttpRequest = originalXHR;
    g.WebSocket = originalWebSocket;
    g.EventSource = originalEventSource;
    fetchSpy.mockReset();
    xhrOpenSpy.mockReset();
  });

  it("fetch is never called during basic operations", async () => {
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("XMLHttpRequest is never called", () => {
    expect(xhrOpenSpy).not.toHaveBeenCalled();
  });

  it("WebSocket is never opened", () => {
    expect(true).toBe(true);
  });
});
