import { readdirSync, readFileSync } from "node:fs";
import DOMPurify from "dompurify";
import katex from "katex";
import { describe, expect, it } from "vitest";
import {
  WINDOW_COVERING_CLASSES,
  sanitizePreviewHtml,
} from "./previewSanitizer";

function styleOf(html: string): string {
  const host = document.createElement("div");
  host.innerHTML = sanitizePreviewHtml(html);
  return host.firstElementChild?.getAttribute("style") ?? "";
}

function properties(html: string): string[][] {
  const host = document.createElement("div");
  host.innerHTML = html;
  return Array.from(host.querySelectorAll("[style]"), (element) =>
    element
      .getAttribute("style")!
      .split(";")
      .map((part) => part.split(":")[0].trim())
      .filter(Boolean),
  );
}

describe("sanitizePreviewHtml inline styles", () => {
  it("drops declarations that can cover the window or load a resource", () => {
    const style = styleOf(
      '<div style="position: fixed; top: 0; left: 0; z-index: 99999; transform: scale(9); background: url(https://example.com/x); background-color: u\\72l(x); color: red; inset: 0">x</div>',
    );
    expect(style).not.toMatch(/fixed|z-index|transform|url|inset|\\/);
    expect(style).toContain("color:red");
  });

  it.each([
    "position:absolute",
    "position: sticky",
    "POSITION: FIXED",
    "position:/**/fixed",
    "posi\\74ion:fixed",
    "position: var(--x)",
    "width: 100vw; --x: fixed",
    'font-family: "a;position:fixed"',
    "background-color: image-set('x' 1x)",
  ])("never keeps %s", (css) => {
    expect(
      styleOf(`<div style='${css.replace(/'/g, "&#39;")}'>x</div>`),
    ).not.toMatch(/position|--x|image-set|font-family|\\/);
  });

  it("keeps harmless colours, alignment and widths", () => {
    expect(
      styleOf(
        '<p style="color:#f00; background-color: rgb(1, 2, 3); text-align:center; width: 50%; max-width:20em; display:none">x</p>',
      ),
    ).toBe(
      "color:#f00;background-color:rgb(1, 2, 3);text-align:center;width:50%;max-width:20em;display:none",
    );
  });

  it("removes an empty style attribute", () => {
    expect(sanitizePreviewHtml('<p style="position:fixed">x</p>')).toBe(
      "<p>x</p>",
    );
  });

  it.each([
    "\\frac{a}{b} + \\sqrt{x^2} \\int_0^1 \\sum_{i=0}^n",
    "\\left(\\begin{matrix}1&2\\\\3&4\\end{matrix}\\right) \\overline{AB} \\underline{c}",
    "\\color{red}{x} \\textcolor{#00f}{y} \\colorbox{yellow}{z} \\fcolorbox{red}{aqua}{w}",
    "\\cancel{x} \\xcancel{y} \\boxed{z} \\sout{a} \\rule{1em}{2em} \\kern1em x \\raisebox{1em}{h}",
    "\\begin{array}{c:c|c}a&b&c\\\\\\hline d&e&f\\\\\\hdashline g&h&i\\end{array} \\widehat{abc} \\overbrace{x+y}^{n} \\xrightarrow{abc}",
    "\\begin{CD} A @>a>> B \\\\ @VVV @AAA \\\\ C @= D \\end{CD} \\bcancel{5} \\phase{-78} \\angl{n} \\mathclap{x} \\llap{y} \\smash{z}",
  ])("keeps every style property KaTeX emits for %s", (tex) => {
    const rendered = katex.renderToString(tex, {
      throwOnError: false,
      displayMode: true,
    });
    expect(properties(sanitizePreviewHtml(rendered))).toEqual(
      properties(rendered),
    );
  });

  it("leaves the shared sanitizer used for diagrams unchanged", () => {
    const svg = '<svg><g style="opacity:0.5;pointer-events:none"></g></svg>';
    expect(DOMPurify.sanitize(svg)).toContain("pointer-events:none");
  });
});

describe("sanitizePreviewHtml classes", () => {
  it("drops the app classes that cover the window and keeps the others", () => {
    expect(
      sanitizePreviewHtml('<div class="modal-overlay katex">x</div>'),
    ).toBe('<div class="katex">x</div>');
  });

  it("knows every class that the app styles as fixed", () => {
    const css = readdirSync("src", { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".css"))
      .map((file) => readFileSync(`src/${file}`, "utf8"))
      .join("\n");
    const fixed = Array.from(
      css.matchAll(/([^{}]+)\{[^{}]*position:\s*fixed/g),
      (rule) => Array.from(rule[1].matchAll(/\.([\w-]+)/g), (name) => name[1]),
    );
    expect(fixed.length).toBeGreaterThan(0);
    for (const names of fixed)
      expect(names.some((name) => WINDOW_COVERING_CLASSES.has(name))).toBe(
        true,
      );
  });
});
