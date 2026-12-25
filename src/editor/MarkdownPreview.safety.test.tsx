import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/preact";

const { isNativePlatform, openExternalLink, readTextFile } = vi.hoisted(() => ({
  isNativePlatform: vi.fn(() => false),
  openExternalLink: vi.fn<(url: string) => Promise<void>>(),
  readTextFile: vi.fn<(path: string) => Promise<string>>(),
}));

vi.mock("../workspace/tauriBridge", () => ({
  fileSrc: vi.fn(),
  readTextFile,
  isNativePlatform,
  openExternalLink,
}));

vi.mock("../settings/store", async () => {
  const { signal } = await import("@preact/signals");
  return { workspacePath: signal<string | null>("/vault") };
});

import { MarkdownPreview } from "./MarkdownPreview";
import { linkIndex } from "../linking/store";

beforeEach(() => {
  isNativePlatform.mockReturnValue(false);
  readTextFile.mockReset();
  openExternalLink.mockReset();
  openExternalLink.mockResolvedValue();
});

afterEach(() => {
  cleanup();
});

function renderNote(source: string, onOpenFile = vi.fn()) {
  return render(
    <MarkdownPreview
      source={source}
      notePath="/vault/folder/current.md"
      onOpenFile={onOpenFile}
    />,
  );
}

function click(element: Element, init?: MouseEventInit): boolean {
  return !fireEvent.click(element, init);
}

describe("MarkdownPreview link clicks", () => {
  it.each([
    "https://example.org/page",
    "http://example.org",
    "mailto:someone@example.org",
    "//example.org/x",
  ])("keeps the desktop webview on the app for %s", (url) => {
    const onOpenFile = vi.fn();
    const { container } = renderNote(`[x](${url})`, onOpenFile);
    expect(click(container.querySelector("a")!)).toBe(true);
    expect(onOpenFile).not.toHaveBeenCalled();
  });

  it.each([
    ["https://example.org/page", "https://example.org/page"],
    ["mailto:someone@example.org", "mailto:someone@example.org"],
    ["//example.org/x", "https://example.org/x"],
  ])("opens %s outside the app after a click, not before", (source, url) => {
    const { container } = renderNote(`[x](${source})`);
    expect(openExternalLink).not.toHaveBeenCalled();
    click(container.querySelector("a")!);
    expect(openExternalLink.mock.calls).toEqual([[url]]);
  });

  it("tells the user when the system cannot open the link", async () => {
    openExternalLink.mockRejectedValue(new Error("no browser"));
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    const { container } = renderNote("[x](https://example.org/page)");
    click(container.querySelector("a")!);
    await waitFor(() => expect(alert).toHaveBeenCalledOnce());
    alert.mockRestore();
  });

  it.each(["file:///etc/passwd", "javascript:alert(1)", "other.md"])(
    "never hands %s to the system",
    (url) => {
      const { container } = renderNote(`[x](${url})`);
      const anchor = container.querySelector("a");
      if (anchor) click(anchor);
      expect(openExternalLink).not.toHaveBeenCalled();
    },
  );

  it.each(["https://example.org/page", "mailto:someone@example.org"])(
    "leaves %s to the Android shell, which opens it in another app",
    (url) => {
      isNativePlatform.mockReturnValue(true);
      const { container } = renderNote(`[x](${url})`);
      expect(click(container.querySelector("a")!)).toBe(false);
      expect(openExternalLink).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["[y](other.md)", "/vault/folder/other.md", "other.md"],
    ["[y](../top.md)", "/vault/top.md", "top.md"],
    ["[y](sub/my%20note.md)", "/vault/folder/sub/my note.md", "my note.md"],
    ["[y](<sub/my note.md>)", "/vault/folder/sub/my note.md", "my note.md"],
  ])("opens the relative link %s inside the app", (source, path, name) => {
    const onOpenFile = vi.fn();
    const { container } = renderNote(source, onOpenFile);
    expect(click(container.querySelector("a")!)).toBe(true);
    expect(onOpenFile).toHaveBeenCalledWith(path, name);
  });

  it("passes a heading fragment and the other-group modifier along", () => {
    const onOpenFile = vi.fn();
    const { container } = renderNote(
      "[y](folder2/note.md#My%20Heading)",
      onOpenFile,
    );
    click(container.querySelector("a")!, { ctrlKey: true });
    expect(onOpenFile).toHaveBeenCalledWith(
      "/vault/folder/folder2/note.md",
      "note.md",
      {
        headingKey: "My Heading",
        otherGroup: true,
        sourceNotePath: "/vault/folder/current.md",
      },
    );
  });

  it.each([
    "[y](../../outside.md)",
    "[y](/etc/passwd)",
    "[y](javascript:alert(1))",
    "[y](file:///etc/passwd)",
    "[y](data:text/html,hi)",
    "[y](obsolete-scheme:thing)",
    '<a href="">y</a>',
    '<a href="?reload=1">y</a>',
  ])("blocks navigation and opens nothing for %s", (source) => {
    isNativePlatform.mockReturnValue(true);
    const onOpenFile = vi.fn();
    const { container } = renderNote(source, onOpenFile);
    expect(click(container.querySelector("a")!)).toBe(true);
    expect(onOpenFile).not.toHaveBeenCalled();
  });

  it("does not interfere with an in-page fragment link", () => {
    const { container } = renderNote("[y](#heading)");
    expect(click(container.querySelector("a")!)).toBe(false);
  });
});

const HOSTILE = [
  "<style>.app { display: none }</style>",
  "<svg><style>body { display: none }</style></svg>",
  '<form action="https://example.org"><input type="text" name="q">',
  '<input type="submit"><input type="image" src="x"><input>',
  "<button>go</button><textarea>t</textarea><select><option>o</option></select></form>",
  '<iframe src="https://example.org"></iframe><object data="x"></object>',
  '<embed src="x"><link rel="stylesheet" href="x"><meta http-equiv="refresh" content="0"><base href="https://example.org">',
].join("\n\n");

const FORBIDDEN =
  "style, form, button, textarea, select, iframe, object, embed, link, meta, base, input:not([type=checkbox])";

describe("MarkdownPreview sanitizing", () => {
  it("drops elements that could restyle the app or submit and navigate", () => {
    const { container } = renderNote(HOSTILE);
    const preview = container.querySelector(".markdown-preview")!;
    expect(preview.querySelectorAll(FORBIDDEN)).toHaveLength(0);
    expect(preview.textContent).not.toContain("display: none");
  });

  it("applies the same rules to a cross-note embed", async () => {
    linkIndex.value = {
      backlinksByPath: new Map(),
      pathsByNoteName: new Map([["shared", ["/vault/shared.md"]]]),
      pathsByAlias: new Map(),
      aliasesByPath: new Map(),
      pathsByTag: new Map(),
      tagsByPath: new Map(),
      tasksByPath: new Map(),
    };
    readTextFile.mockResolvedValue(`embedded marker\n\n${HOSTILE}`);
    const { container } = renderNote("![[shared]]");
    await waitFor(() =>
      expect(container.textContent).toContain("embedded marker"),
    );
    const body = container.querySelector(".embed-frame-body")!;
    expect(body.querySelectorAll(FORBIDDEN)).toHaveLength(0);
  });

  it("keeps KaTeX styling, task checkboxes, tables and images", () => {
    const { container } = renderNote(
      [
        "$$x^2$$",
        "- [x] done\n- [ ] open",
        "| a | b |\n| - | - |\n| 1 | 2 |",
        "![pic](https://example.org/a.png)",
        '<input type="checkbox">',
      ].join("\n\n"),
    );
    expect(container.querySelector(".katex [style]")).not.toBeNull();
    const boxes = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    );
    expect(boxes.map((box) => box.checked)).toEqual([true, false, false]);
    expect(boxes.every((box) => box.disabled)).toBe(true);
    expect(container.querySelector("table td")?.textContent).toBe("1");
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "https://example.org/a.png",
    );
  });
});
