import DOMPurify from "dompurify";

const FORBIDDEN_PREVIEW_TAGS = [
  "style",
  "form",
  "button",
  "textarea",
  "select",
  "iframe",
  "object",
  "embed",
  "link",
  "meta",
  "base",
];

const SIDES = ["", "-top", "-right", "-bottom", "-left"];

const ALLOWED_STYLE_PROPERTIES = new Set([
  "color",
  "background-color",
  "text-align",
  "text-decoration",
  "vertical-align",
  "white-space",
  "font-size",
  "font-style",
  "font-weight",
  "line-height",
  "display",
  "position",
  "top",
  "right",
  "bottom",
  "left",
  "width",
  "min-width",
  "max-width",
  "height",
  "min-height",
  "max-height",
  ...SIDES.flatMap((side) => [
    `margin${side}`,
    `padding${side}`,
    `border${side}`,
    `border${side}-width`,
    `border${side}-style`,
    `border${side}-color`,
  ]),
]);

const RESTRICTED_STYLE_VALUES: Record<string, RegExp> = {
  display: /^(none|inline|block|inline-block)$/i,
  position: /^(relative|static)$/i,
};

const PLAIN_STYLE_VALUE = /^[a-z0-9#%.,+\-*/\s()!]+$/i;
const STYLE_FUNCTION = /([a-z0-9-]*)\(/gi;
const ALLOWED_STYLE_FUNCTIONS = new Set([
  "",
  "calc",
  "rgb",
  "rgba",
  "hsl",
  "hsla",
]);

function isAllowedDeclaration(property: string, value: string): boolean {
  if (!ALLOWED_STYLE_PROPERTIES.has(property)) return false;
  const restricted = RESTRICTED_STYLE_VALUES[property];
  if (restricted) return restricted.test(value);
  return (
    PLAIN_STYLE_VALUE.test(value) &&
    !value.includes("/*") &&
    Array.from(value.matchAll(STYLE_FUNCTION)).every((call) =>
      ALLOWED_STYLE_FUNCTIONS.has(call[1].toLowerCase()),
    )
  );
}

function allowedStyle(style: string): string {
  return style
    .split(";")
    .flatMap((declaration) => {
      const colon = declaration.indexOf(":");
      const property = declaration.slice(0, colon).trim().toLowerCase();
      const value = declaration.slice(colon + 1).trim();
      return colon > 0 && isAllowedDeclaration(property, value)
        ? [`${property}:${value}`]
        : [];
    })
    .join(";");
}

export const WINDOW_COVERING_CLASSES = new Set([
  "compact-tools",
  "context-menu",
  "graph-view-overlay",
  "image-overlay",
  "mermaid-fullscreen",
  "modal-overlay",
  "workspace-switcher-menu",
]);

function allowedClasses(value: string): string {
  return value
    .split(/\s+/)
    .filter((name) => name && !WINDOW_COVERING_CLASSES.has(name))
    .join(" ");
}

export const PREVIEW_SANITIZE_OPTIONS = {
  ADD_ATTR: ["data-mermaid-source"],
  FORBID_TAGS: FORBIDDEN_PREVIEW_TAGS,
};

export function addPreviewHooks(purifier: ReturnType<typeof DOMPurify>): void {
  purifier.addHook("uponSanitizeAttribute", (_node, data) => {
    if (data.attrName !== "style" && data.attrName !== "class") return;
    const allowed =
      data.attrName === "style"
        ? allowedStyle(data.attrValue)
        : allowedClasses(data.attrValue);
    if (allowed) data.attrValue = allowed;
    else data.keepAttr = false;
  });
  purifier.addHook("uponSanitizeElement", (node, data) => {
    if (data.tagName !== "input") return;
    const input = node as Element;
    if (input.getAttribute("type")?.toLowerCase() === "checkbox") {
      input.setAttribute("disabled", "");
    } else {
      input.parentNode?.removeChild(input);
    }
  });
}

const previewPurifier = DOMPurify(window);
addPreviewHooks(previewPurifier);

export function sanitizePreviewHtml(html: string): string {
  return previewPurifier.sanitize(html, PREVIEW_SANITIZE_OPTIONS);
}
