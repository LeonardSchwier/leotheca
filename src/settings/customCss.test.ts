import { describe, it, expect, vi, beforeEach } from "vitest";
import { applyCustomCss, removeCustomCss } from "./customCss";
import { readTextFile } from "../workspace/tauriBridge";

vi.mock("../workspace/tauriBridge", () => ({
  readTextFile: vi.fn(),
}));

describe("applyCustomCss", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const existing = document.getElementById("leotheca-custom-css");
    if (existing) {
      existing.remove();
    }
  });

  it("applies custom CSS when the file exists and is within the workspace", async () => {
    vi.mocked(readTextFile).mockResolvedValue("body { background: #fff; }");

    const result = await applyCustomCss("/workspace", ".leotheca/custom.css");

    expect(result).toBe(true);
    const style = document.getElementById("leotheca-custom-css");
    expect(style).not.toBeNull();
    expect(style?.textContent).toBe("body { background: #fff; }");
    expect(readTextFile).toHaveBeenCalledWith(
      "/workspace/.leotheca/custom.css",
    );
  });

  it.each([
    "../evil.css",
    ".leotheca/../../evil.css",
    "/etc/evil.css",
    "C:/evil.css",
  ])("refuses %j and reads nothing", async (path) => {
    vi.mocked(readTextFile).mockResolvedValue("body { background: #fff; }");

    const result = await applyCustomCss("/workspace", path);

    expect(result).toBe(false);
    expect(document.getElementById("leotheca-custom-css")).toBeNull();
    expect(readTextFile).not.toHaveBeenCalled();
  });

  it("reads the CSS file below an absolute desktop workspace, not the workspace itself", async () => {
    vi.mocked(readTextFile).mockResolvedValue("body { background: #fff; }");

    const result = await applyCustomCss("/home/me/vault", "theme/custom.css");

    expect(result).toBe(true);
    expect(readTextFile).toHaveBeenCalledWith(
      "/home/me/vault/theme/custom.css",
    );
  });

  it("returns false when the file is missing", async () => {
    vi.mocked(readTextFile).mockRejectedValue(new Error("File not found"));

    const result = await applyCustomCss("/workspace", ".leotheca/custom.css");

    expect(result).toBe(false);
    const style = document.getElementById("leotheca-custom-css");
    expect(style).toBeNull();
  });

  it("returns false when the CSS file is empty", async () => {
    vi.mocked(readTextFile).mockResolvedValue("   \n  ");

    const result = await applyCustomCss("/workspace", ".leotheca/custom.css");

    expect(result).toBe(false);
    const style = document.getElementById("leotheca-custom-css");
    expect(style).toBeNull();
  });

  it("replaces existing custom CSS when called again", async () => {
    vi.mocked(readTextFile)
      .mockResolvedValueOnce("body { color: red; }")
      .mockResolvedValueOnce("body { color: blue; }");

    await applyCustomCss("/workspace", ".leotheca/custom.css");
    let style = document.getElementById("leotheca-custom-css");
    expect(style?.textContent).toBe("body { color: red; }");

    await applyCustomCss("/workspace", ".leotheca/custom.css");
    style = document.getElementById("leotheca-custom-css");
    expect(style?.textContent).toBe("body { color: blue; }");
  });
});

describe("removeCustomCss", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("removes the custom CSS style tag", async () => {
    vi.mocked(readTextFile).mockResolvedValue("body { color: red; }");

    await applyCustomCss("/workspace", ".leotheca/custom.css");
    expect(document.getElementById("leotheca-custom-css")).not.toBeNull();

    removeCustomCss();
    expect(document.getElementById("leotheca-custom-css")).toBeNull();
  });

  it("does nothing if no custom CSS is present", () => {
    removeCustomCss();
    expect(document.getElementById("leotheca-custom-css")).toBeNull();
  });
});
