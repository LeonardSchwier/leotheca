import { afterEach, describe, expect, it, vi } from "vitest";

describe("pending captures across a restart", () => {
  afterEach(() => {
    Reflect.deleteProperty(window, "localStorage");
  });

  it("keeps the captures stored by the previous session", async () => {
    const stored = new Map([
      [
        "leotheca-pending-captures",
        JSON.stringify([{ id: "c1", text: "kept", status: "pending" }]),
      ],
    ]);
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => void stored.set(key, value),
      },
    });
    vi.resetModules();
    const { initPendingCaptures, pendingCapturesStore } =
      await import("./pendingCaptures");

    initPendingCaptures();

    expect(pendingCapturesStore.value.map((c) => c.text)).toEqual(["kept"]);
  });
});
