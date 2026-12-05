import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import {
  HIGHLIGHT_COLOR_CHOICES,
  highlightColorEmoji,
} from "../editor/highlightColors";
import { HighlightColorPicker } from "./HighlightColorPicker";

afterEach(cleanup);

const RED = "\u{1F534}";

describe("HighlightColorPicker", () => {
  it("shows a closed trigger button and no menu initially", () => {
    render(<HighlightColorPicker insert={vi.fn()} onClose={vi.fn()} />);
    expect(
      screen.getByRole("button", { name: /Highlight color/i }),
    ).toBeTruthy();
    expect(document.querySelector(".highlight-picker-menu")).toBeNull();
  });

  it("opens the menu on trigger click, listing Plain first then all five colors", () => {
    render(<HighlightColorPicker insert={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Highlight color/i }));
    const menu = screen.getByRole("menu");
    const items = Array.from(
      menu.querySelectorAll('[role="menuitem"]'),
    ) as HTMLElement[];
    expect(items.map((el) => el.getAttribute("aria-label"))).toEqual([
      "Highlight: Plain",
      ...HIGHLIGHT_COLOR_CHOICES.map((c) => `Highlight: ${c.label}`),
    ]);
  });

  it("inserts the chosen color's emoji marker and calls onClose", () => {
    const insert = vi.fn();
    const onClose = vi.fn();
    render(<HighlightColorPicker insert={insert} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: /Highlight color/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Highlight: Red/i }));

    expect(insert).toHaveBeenCalledWith(`==${RED} ==`, RED.length + 3);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("each colored swatch inserts its own emoji from the shared source of truth", () => {
    const insert = vi.fn();
    render(<HighlightColorPicker insert={insert} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Highlight color/i }));
    fireEvent.click(
      screen.getByRole("menuitem", { name: /Highlight: Green/i }),
    );
    const expectedEmoji = highlightColorEmoji("green")!;
    expect(insert).toHaveBeenCalledWith(
      `==${expectedEmoji} ==`,
      expectedEmoji.length + 3,
    );
  });

  it("Plain inserts a color-less marker with the caret right after ==", () => {
    const insert = vi.fn();
    render(<HighlightColorPicker insert={insert} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Highlight color/i }));
    fireEvent.click(
      screen.getByRole("menuitem", { name: /Highlight: Plain/i }),
    );
    expect(insert).toHaveBeenCalledWith("====", 2);
  });

  it("closes the menu on outside click", () => {
    render(<HighlightColorPicker insert={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Highlight color/i }));
    expect(document.querySelector(".highlight-picker-menu")).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(document.querySelector(".highlight-picker-menu")).toBeNull();
  });

  it("closes the menu on Escape", () => {
    render(<HighlightColorPicker insert={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Highlight color/i }));
    expect(document.querySelector(".highlight-picker-menu")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.querySelector(".highlight-picker-menu")).toBeNull();
  });

  it("passes referentially-stable onClick handlers to its swatches across parent re-renders", () => {
    const { rerender } = render(
      <div>
        <HighlightColorPicker insert={vi.fn()} onClose={vi.fn()} />
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Highlight color/i }));
    const menu = screen.getByRole("menu");
    const swatches = Array.from(
      menu.querySelectorAll(".highlight-picker-swatch"),
    );
    expect(swatches).toHaveLength(6);
    const handlersBefore = swatches.map(
      (sw) => (sw as HTMLButtonElement).onclick,
    );

    rerender(
      <div>
        <HighlightColorPicker insert={vi.fn()} onClose={vi.fn()} />
      </div>,
    );
    const handlersAfter = Array.from(
      screen.getByRole("menu").querySelectorAll(".highlight-picker-swatch"),
    ).map((sw) => (sw as HTMLButtonElement).onclick);
    expect(handlersAfter).toHaveLength(6);
    for (let i = 0; i < handlersBefore.length; i++) {
      expect(handlersAfter[i]).toBe(handlersBefore[i]);
    }
  });

  it("calls the CURRENT insert/onClose from the first render, not a stale captured closure", () => {
    const insertA = vi.fn();
    const onCloseA = vi.fn();
    const insertB = vi.fn();
    const onCloseB = vi.fn();
    const { rerender } = render(
      <HighlightColorPicker insert={insertA} onClose={onCloseA} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Highlight color/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Highlight: Red/i }));
    expect(insertA).toHaveBeenCalledTimes(1);
    expect(onCloseA).toHaveBeenCalledTimes(1);

    rerender(<HighlightColorPicker insert={insertB} onClose={onCloseB} />);

    fireEvent.click(screen.getByRole("menuitem", { name: /Highlight: Red/i }));

    expect(insertB).toHaveBeenCalledTimes(1);
    expect(onCloseB).toHaveBeenCalledTimes(1);
    expect(insertA).toHaveBeenCalledTimes(1);
    expect(onCloseA).toHaveBeenCalledTimes(1);
  });
});
