import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/preact";

vi.mock("../workspace/tauriBridge", () => ({
  fileSrc: vi.fn(async (path: string) => `asset://localhost${path}`),
  readTextFile: vi.fn(),
  writeWorkspaceBinaryFile: vi.fn(),
}));

vi.mock("../settings/store", async () => {
  const { signal } = await import("@preact/signals");
  return { workspacePath: signal<string | null>("/vault") };
});

import { attachmentsInsertText } from "./attachments";
import { MarkdownPreview } from "./MarkdownPreview";
import { fileSrc } from "../workspace/tauriBridge";

const NOTE_PATH = "/vault/notes/today.md";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.mocked(fileSrc).mockClear();
});

async function insertAndRender(originalName: string | undefined) {
  vi.spyOn(Math, "random").mockReturnValue(0.123456789);
  const source = await attachmentsInsertText(
    [{ bytes: new Uint8Array(), mimeType: "image/png", originalName }],
    {
      notePath: NOTE_PATH,
      workspaceRoot: "/vault",
      attachmentsFolder: "my files (new)",
      now: 1,
    },
  );
  return render(<MarkdownPreview source={source} notePath={NOTE_PATH} />);
}

describe("inserted attachment links render in the preview", () => {
  it.each([
    [undefined, "Pasted image 1-4fzzzx.png"],
    ["Holiday (1).png", "Holiday (1)-4fzzzx.png"],
    ["shot).png", "shot)-4fzzzx.png"],
    ["100% #1 done.png", "100% #1 done-4fzzzx.png"],
    ["Gr\u00fc\u00dfe (a.png", "Gr\u00fc\u00dfe (a-4fzzzx.png"],
  ])("loads the original file for %j", async (originalName, savedName) => {
    const { container } = await insertAndRender(originalName);
    const expectedPath = `/vault/my files (new)/${savedName}`;

    await waitFor(() => {
      expect(fileSrc).toHaveBeenCalledWith(expectedPath);
    });
    await waitFor(() => {
      expect(container.querySelector("img")?.getAttribute("src")).toBe(
        `asset://localhost${expectedPath}`,
      );
    });
  });

  it.each(["![](%2E%2E/%2E%2E/secret.png)", "![](%2Fetc%2Fsecret.png)"])(
    "never loads an encoded escape from the workspace: %s",
    (source) => {
      render(<MarkdownPreview source={source} notePath={NOTE_PATH} />);
      expect(fileSrc).not.toHaveBeenCalled();
    },
  );

  it("keeps a malformed percent sequence as part of the file name", async () => {
    render(<MarkdownPreview source="![](bad%zz.png)" notePath={NOTE_PATH} />);
    await waitFor(() => {
      expect(fileSrc).toHaveBeenCalledWith("/vault/notes/bad%zz.png");
    });
  });
});
