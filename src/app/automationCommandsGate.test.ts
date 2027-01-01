import { beforeEach, describe, expect, it, vi } from "vitest";

const { native, consume } = vi.hoisted(() => ({
  native: vi.fn(() => true),
  consume: vi.fn<(url: string) => Promise<boolean>>(async () => true),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: native },
}));
vi.mock("../workspace/tauriBridge", () => ({ consumeTrustedLaunch: consume }));

const { confirmOutsideLink, isTrustedLaunch } =
  await import("./automationCommandsGate");
const { confirmRequest } = await import("./confirmDialog");

describe("automation link gate", () => {
  beforeEach(() => {
    confirmRequest.value = null;
    native.mockReturnValue(true);
    consume.mockClear();
  });

  it("asks the Android app whether it sent the link itself", async () => {
    await expect(isTrustedLaunch("leotheca://new-note")).resolves.toBe(true);
    expect(consume).toHaveBeenCalledWith("leotheca://new-note");
  });

  it("never trusts a desktop deep link", async () => {
    native.mockReturnValue(false);
    await expect(isTrustedLaunch("leotheca://new-note")).resolves.toBe(false);
    expect(consume).not.toHaveBeenCalled();
  });

  it("does not let a second link replace an open confirmation", async () => {
    void confirmOutsideLink("first");

    await expect(confirmOutsideLink("second")).resolves.toBe(false);
    expect(confirmRequest.value?.message).toBe("first");
  });
});
