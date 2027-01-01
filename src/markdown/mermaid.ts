import { marked, type Tokens } from "marked";
import mermaid from "mermaid";
import DOMPurify from "dompurify";

let mermaidRenderingActive = true;

export function setMermaidRenderingEnabled(enabled: boolean): void {
  mermaidRenderingActive = enabled;
}

export type MermaidTheme = "light" | "dark";

export function getAppMermaidTheme(): MermaidTheme {
  if (typeof document === "undefined") return "light";
  const explicit = document.documentElement.getAttribute("data-theme");
  if (explicit === "dark") return "dark";
  if (explicit === "light") return "light";
  const dark =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  return dark ? "dark" : "light";
}

export function watchAppMermaidTheme(
  onChange: (theme: MermaidTheme) => void,
): () => void {
  if (typeof document === "undefined") return () => {};
  let last = getAppMermaidTheme();
  const check = () => {
    const next = getAppMermaidTheme();
    if (next === last) return;
    last = next;
    onChange(next);
  };
  let observer: MutationObserver | undefined;
  if (typeof MutationObserver !== "undefined") {
    observer = new MutationObserver(check);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
  }
  const media =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : undefined;
  media?.addEventListener?.("change", check);
  return () => {
    observer?.disconnect();
    media?.removeEventListener?.("change", check);
  };
}

let initializedTheme: MermaidTheme | null = null;
function ensureMermaidInitialized(theme: MermaidTheme) {
  if (initializedTheme === theme) return;
  initializedTheme = theme;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: theme === "dark" ? "dark" : "default",
    fontFamily: "inherit",
    suppressErrorRendering: true,
    htmlLabels: false,
    flowchart: { useMaxWidth: true },
    sequence: { useMaxWidth: true },
    gantt: { useMaxWidth: true },
  });
}

let mermaidCounter = 0;

export async function renderMermaidToSvg(
  source: string,
  theme: MermaidTheme = getAppMermaidTheme(),
): Promise<string> {
  const id = `mermaid-render-${mermaidCounter++}`;
  try {
    ensureMermaidInitialized(theme);
    const result = await mermaid.render(id, source);
    if (typeof result.svg !== "string" || result.svg.length === 0) {
      throw new Error("mermaid produced no SVG");
    }
    return sanitizeMermaidSvg(result.svg);
  } catch (error) {
    if (typeof document !== "undefined") {
      document.getElementById(id)?.remove();
      document.getElementById(`d${id}`)?.remove();
    }
    return mermaidErrorHtml(source, error);
  }
}

const mermaidExtension = {
  name: "mermaid",
  level: "block" as const,
  start(src: string): number | undefined {
    const match = /^[ ]{0,3}```mermaid(\s|$)/m.exec(src);
    return match ? match.index : undefined;
  },
  tokenizer(src: string): Tokens.Generic | undefined {
    if (!mermaidRenderingActive) return undefined;
    const fence = /^(`{3,}|~{3,})mermaid[ \t]*\r?\n?/.exec(src);
    if (!fence) return undefined;
    const lines = src.slice(fence[0].length).split("\n");
    const bodyLines: string[] = [];
    let closed = false;
    for (let i = 0; i < lines.length; i++) {
      if (/^[ ]{0,3}```+[ \t]*$/.test(lines[i])) {
        closed = true;
        break;
      }
      bodyLines.push(lines[i]);
    }
    if (!closed) return undefined;
    const raw = bodyLines.join("\n").trim();
    if (!raw) return undefined;
    return {
      type: "mermaid",
      raw: fence[0] + bodyLines.join("\n") + "\n```",
      text: raw,
    };
  },
  renderer(token: Tokens.Generic): string {
    const encoded = encodeURIComponent(token.text as string);
    return `<div class="mermaid-placeholder" data-mermaid-source="${encoded}"></div>`;
  },
};

const EVENT_HANDLER_ATTRIBUTE = /\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi;

export function stripEventHandlerAttributes(markup: string): string {
  let previous: string;
  let current = markup;
  do {
    previous = current;
    current = current.replace(EVENT_HANDLER_ATTRIBUTE, "");
  } while (current !== previous);
  return current;
}

export function sanitizeMermaidSvg(svg: string): string {
  const regexSanitized = stripEventHandlerAttributes(svg)
    .replace(
      /(href|src|xlink:href)\s*=\s*"(?:javascript:|data:text\/html)[^"]*"/gi,
      '$1="#"',
    )
    .replace(
      /(href|src|xlink:href)\s*=\s*(?:javascript:|data:text\/html)[^\s>]+/gi,
      "$1=#",
    );
  return DOMPurify.sanitize(regexSanitized, {
    FORBID_TAGS: [
      "foreignObject",
      "use",
      "script",
      "iframe",
      "object",
      "embed",
    ],
  });
}

export function sanitizeMermaidSvgForInjection(svg: string): string {
  const regexSanitized = stripEventHandlerAttributes(svg)
    .replace(
      /(href|src|xlink:href)\s*=\s*"(?:javascript:|data:text\/html)[^"]*"/gi,
      '$1="#"',
    )
    .replace(
      /(href|src|xlink:href)\s*=\s*(?:javascript:|data:text\/html)[^\s>]+/gi,
      "$1=#",
    );
  return DOMPurify.sanitize(regexSanitized, {
    USE_PROFILES: { svg: true },
    FORBID_TAGS: [
      "script",
      "iframe",
      "object",
      "embed",
      "foreignObject",
      "use",
    ],
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function mermaidErrorHtml(source: string, error?: unknown): string {
  const reason =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  const firstLine = reason.split("\n")[0].trim().slice(0, 200);
  const notice = firstLine
    ? `<p class="mermaid-error-message">${escapeHtml(firstLine)}</p>`
    : "";
  return (
    `<div class="mermaid-error" role="note">` +
    `<p class="mermaid-error-title">This diagram could not be rendered.</p>${notice}` +
    `<pre><code class="language-mermaid">${escapeHtml(source)}</code></pre></div>`
  );
}

marked.use({ extensions: [mermaidExtension] });
