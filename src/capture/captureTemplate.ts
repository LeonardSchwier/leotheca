import { trimTrailingNewlines } from "../lib/trimTrailingNewlines";
import { readTextFile } from "../workspace/tauriBridge";

export const MAX_CAPTURE_TEMPLATE_BYTES = 64 * 1024;

export interface CaptureTemplateValues {
  content: string;
  title?: string;
  url?: string;
  date?: Date;
}

const PLACEHOLDER = /\{\{\s*(content|title|url|date|time)\s*\}\}/g;

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function singleLine(value: string): string {
  return value.replace(/[\r\n\u2028\u2029\u0085]+/g, " ").trim();
}

export function renderCaptureTemplate(
  template: string,
  values: CaptureTemplateValues,
): string {
  const when = values.date ?? new Date();
  const dateText = `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}`;
  const timeText = `${pad(when.getHours())}:${pad(when.getMinutes())}`;
  const body = values.content.trim();
  const url = singleLine(values.url ?? "");
  const title = singleLine(values.title ?? "");

  let usedContent = false;
  let usedUrl = false;
  let rendered = template.replace(PLACEHOLDER, (_match, name: string) => {
    switch (name) {
      case "content":
        usedContent = true;
        return body;
      case "title":
        return title;
      case "url":
        usedUrl = true;
        return url;
      case "date":
        return dateText;
      default:
        return timeText;
    }
  });

  const lineEnding = rendered.includes("\r\n") ? "\r\n" : "\n";
  rendered = trimTrailingNewlines(rendered);
  if (!usedContent) {
    rendered =
      rendered === "" ? body : `${rendered}${lineEnding}${lineEnding}${body}`;
  }
  if (url && !usedUrl) {
    rendered = `${rendered}${lineEnding}${lineEnding}Source: <${url}>`;
  }
  return rendered;
}

export function isCaptureTemplatePathAllowed(
  workspaceRoot: string,
  templatesFolder: string,
  path: string,
): boolean {
  const normalized = path.replace(/\\/g, "/");
  if (normalized.split("/").some((segment) => segment === "..")) return false;
  const folder = templatesFolder.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  const root = workspaceRoot.replace(/\\/g, "/").replace(/\/+$/, "");
  const prefix = folder ? `${root}/${folder}/` : `${root}/`;
  if (!normalized.startsWith(prefix)) return false;
  const rest = normalized.slice(prefix.length);
  return rest.length > 0 && !rest.includes("/");
}

export async function loadCaptureTemplate(
  workspaceRoot: string,
  templatesFolder: string,
  path: string,
): Promise<string> {
  if (!isCaptureTemplatePathAllowed(workspaceRoot, templatesFolder, path)) {
    throw new Error("Template is not inside the templates folder");
  }
  let text: string;
  try {
    text = await readTextFile(path);
  } catch {
    throw new Error("Template could not be read");
  }
  if (typeof text !== "string") throw new Error("Template could not be read");
  if (text.length > MAX_CAPTURE_TEMPLATE_BYTES) {
    throw new Error("Template is larger than 64 KiB");
  }
  return text;
}
