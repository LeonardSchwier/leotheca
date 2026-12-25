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

export const PREVIEW_SANITIZE_OPTIONS = {
  ADD_ATTR: ["data-mermaid-source"],
  FORBID_TAGS: FORBIDDEN_PREVIEW_TAGS,
};

export function addPreviewHooks(purifier: ReturnType<typeof DOMPurify>): void {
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
