import { cleanup, fireEvent, render } from "@testing-library/preact";
import { afterEach, expect, it, vi } from "vitest";
import { WorkspaceHome, newestPaths } from "./WorkspaceHome";
import { linkIndex } from "../../linking/store";

vi.hoisted(() => {
  window.matchMedia = vi
    .fn()
    .mockReturnValue({ matches: false, addEventListener: vi.fn() });
});
const previous = linkIndex.value;
afterEach(() => {
  cleanup();
  linkIndex.value = previous;
});

it("bounds recent notes, preserves timestamp ties and excludes another workspace", () => {
  const times = new Map<string, number>(
    Array.from({ length: 10000 }, (_, i) => [`/w/${i}.md`, i] as const),
  );
  expect(newestPaths("/w", times)).toEqual(
    [9999, 9998, 9997, 9996, 9995].map((i) => `/w/${i}.md`),
  );
  expect(
    newestPaths(
      "/w",
      new Map([
        ["/wrong/a.md", 99],
        ["/w/a.md", 2],
        ["/w/b.md", 2],
      ]),
    ),
  ).toEqual(["/w/a.md", "/w/b.md"]);
});
it("opens the original nested note and exposes creation when empty", async () => {
  const open = vi.fn(),
    create = vi.fn().mockResolvedValue(true);
  linkIndex.value = { ...previous, mtimeByPath: new Map() };
  const { getByText, queryByText, findByText } = render(
    <WorkspaceHome root="/w" onOpen={open} onCreate={create} />,
  );
  expect(queryByText("Recently edited")).toBeNull();
  fireEvent.click(getByText("New note"));
  expect(create).toHaveBeenCalledOnce();
  linkIndex.value = {
    ...previous,
    mtimeByPath: new Map([["/w/travel/May.md", 1]]),
  };
  fireEvent.click(await findByText("May"));
  expect(open).toHaveBeenCalledWith("/w/travel/May.md", "May.md");
});
