import { beforeAll, describe, expect, it } from "vitest";
import { renderMermaidToSvg, sanitizeMermaidSvgForInjection } from "./mermaid";

beforeAll(() => {
  const svg = window.SVGElement.prototype as unknown as Record<string, unknown>;
  svg.getBBox = () => ({ x: 0, y: 0, width: 50, height: 10 });
  svg.getComputedTextLength = () => 50;
});

describe("mermaid labels", () => {
  it.each([
    ["flowchart LR\n A[Alpha] -->|edge| B[Beta]", ["Alpha", "edge", "Beta"]],
    ["classDiagram\n class Gamma", ["Gamma"]],
    ["stateDiagram-v2\n [*] --> Epsilon", ["Epsilon"]],
  ])(
    "survive both sanitizing passes for %s",
    async (source, labels) => {
      const rendered = await renderMermaidToSvg(source, "light");
      const host = document.createElement("div");
      host.innerHTML = sanitizeMermaidSvgForInjection(rendered);
      for (const style of host.querySelectorAll("style")) style.remove();

      expect(host.querySelector("foreignObject")).toBeNull();
      for (const label of labels) expect(host.textContent).toContain(label);
    },
    30000,
  );
});
