import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

type CloseHandler = (event: { preventDefault: () => void }) => Promise<void>;

const { handlers, stop, isTauri } = vi.hoisted(() => ({
  handlers: [] as CloseHandler[],
  stop: vi.fn(),
  isTauri: vi.fn(() => true),
}));

vi.mock("@tauri-apps/api/core", () => ({ isTauri }));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    onCloseRequested: async (handler: CloseHandler) => {
      handlers.push(handler);
      return stop;
    },
  }),
}));

import { confirmRequest } from "./confirmDialog";
import {
  CLOSE_SAVE_LIMIT_MS,
  guardWindowClose,
  mayCloseWindow,
} from "./windowClose";

function fakeSaves(unsaved: string[], flushAll = () => Promise.resolve()) {
  return { flushAll: vi.fn(flushAll), unsavedPaths: vi.fn(() => unsaved) };
}

let limit: AbortController;
const timeout = vi.spyOn(AbortSignal, "timeout");
const asked = () =>
  vi.waitFor(() => expect(confirmRequest.value).not.toBeNull());

beforeEach(() => {
  limit = new AbortController();
  timeout.mockReset().mockImplementation(() => limit.signal);
  handlers.length = 0;
  stop.mockClear();
  isTauri.mockReturnValue(true);
  confirmRequest.value = null;
});

afterAll(() => timeout.mockRestore());

describe("mayCloseWindow", () => {
  it("saves and closes without a question when nothing is left over", async () => {
    const saves = fakeSaves([]);
    expect(await mayCloseWindow(saves, 1)).toBe(true);
    expect(saves.flushAll).toHaveBeenCalledWith(1);
    expect(confirmRequest.value).toBeNull();
  });

  it.each([true, false])(
    "asks when a save failed and follows the answer %s",
    async (answer) => {
      const result = mayCloseWindow(fakeSaves(["/vault/a.md"]), 1);
      await asked();
      expect(confirmRequest.value?.message).toContain("a.md");
      confirmRequest.value?.resolve(answer);
      expect(await result).toBe(answer);
    },
  );

  it("still saves and closes in a webview without AbortSignal.timeout", async () => {
    const original = Object.getOwnPropertyDescriptor(AbortSignal, "timeout")!;
    Object.defineProperty(AbortSignal, "timeout", {
      value: undefined,
      configurable: true,
    });
    try {
      const saves = fakeSaves([]);
      expect(await mayCloseWindow(saves, 1)).toBe(true);
      expect(saves.flushAll).toHaveBeenCalledWith(1);
    } finally {
      Object.defineProperty(AbortSignal, "timeout", original);
    }
  });

  it("asks instead of waiting for ever when a save hangs", async () => {
    const saves = fakeSaves(["/vault/a.md"], () => new Promise(() => {}));
    const result = mayCloseWindow(saves, 1);
    await Promise.resolve();
    expect(timeout).toHaveBeenCalledWith(CLOSE_SAVE_LIMIT_MS);
    expect(confirmRequest.value).toBeNull();
    limit.abort();
    await asked();
    confirmRequest.value?.resolve(false);
    expect(await result).toBe(false);
  });
});

describe("guardWindowClose", () => {
  it("keeps the window open only when closing is refused", async () => {
    const answers = [false, true];
    guardWindowClose(async () => answers.shift()!);
    const preventDefault = vi.fn();
    await handlers[0]({ preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
    await handlers[0]({ preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
  });

  it("ignores a second close request while the first is still open", async () => {
    let answer!: (close: boolean) => void;
    const mayClose = vi.fn(
      () => new Promise<boolean>((resolve) => (answer = resolve)),
    );
    guardWindowClose(mayClose);
    const first = handlers[0]({ preventDefault: vi.fn() });
    const second = vi.fn();
    await handlers[0]({ preventDefault: second });
    expect(second).toHaveBeenCalledOnce();
    expect(mayClose).toHaveBeenCalledOnce();
    answer(true);
    await first;
  });

  it("stops listening on cleanup and does nothing outside the desktop app", async () => {
    guardWindowClose(async () => true)();
    await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce());

    isTauri.mockReturnValue(false);
    guardWindowClose(async () => true);
    expect(handlers).toHaveLength(1);
  });
});
