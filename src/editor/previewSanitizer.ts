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

const previewPurifier = DOMPurify(window);

previewPurifier.addHook("uponSanitizeElement", (node, data) => {
  if (data.tagName !== "input") return;
  const input = node as Element;
  if (input.getAttribute("type")?.toLowerCase() === "checkbox") {
    input.setAttribute("disabled", "");
  } else {
    input.parentNode?.removeChild(input);
  }
});

export function sanitizePreviewHtml(html: string): string {
  return previewPurifier.sanitize(html, {
    ADD_ATTR: ["data-mermaid-source"],
    FORBID_TAGS: FORBIDDEN_PREVIEW_TAGS,
  });
}
