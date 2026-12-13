import { buildPrintDocument } from "./printNote";

async function responseToDataUrl(response: Response): Promise<string> {
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () =>
      reject(reader.error ?? new Error("Could not read image data"));
    reader.readAsDataURL(blob);
  });
}

export interface InlineLocalImagesDeps {
  fetchImpl?: typeof fetch;
  parser?: DOMParser;
}

export async function inlineLocalImages(
  html: string,
  deps: InlineLocalImagesDeps = {},
): Promise<string> {
  const { fetchImpl = fetch, parser = new DOMParser() } = deps;

  const parsed = parser.parseFromString(html, "text/html");

  function isAllowedSrc(src: string): boolean {
    if (src.startsWith("data:")) return false;
    if (src.startsWith("asset://")) return true;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(src)) return false;
    return true;
  }

  const imageSources = Array.from(
    new Set(
      Array.from(parsed.querySelectorAll("img"))
        .map((img) => img.getAttribute("src"))
        .filter(
          (src): src is string =>
            !!src && !src.startsWith("data:") && isAllowedSrc(src),
        ),
    ),
  );

  const dataUriBySrc = new Map<string, string>();
  await Promise.all(
    imageSources.map(async (src) => {
      try {
        const response = await fetchImpl(src);
        if (!response.ok) return;
        dataUriBySrc.set(src, await responseToDataUrl(response));
      } catch {}
    }),
  );

  if (dataUriBySrc.size === 0) return html;

  const SRC_ATTR = /src\s*=\s*("([^"]*)"|'([^']*)')/gi;
  return replaceImgTags(html, (tag) => {
    let srcMatch: RegExpExecArray | null = null;
    SRC_ATTR.lastIndex = 0;
    let candidate: RegExpExecArray | null;
    while ((candidate = SRC_ATTR.exec(tag)) !== null) srcMatch = candidate;
    if (!srcMatch) return tag;
    const quote = srcMatch[1].startsWith("'") ? "'" : '"';
    const original = srcMatch[2] ?? srcMatch[3] ?? "";
    if (!original || original.startsWith("data:")) return tag;
    const replacement = dataUriBySrc.get(original);
    if (!replacement) return tag;
    const valueWithQuotes = srcMatch[1];
    const valueOffset =
      (srcMatch.index as number) +
      (srcMatch[0].length - valueWithQuotes.length);
    return (
      tag.slice(0, valueOffset) +
      `${quote}${replacement}${quote}` +
      tag.slice(valueOffset + valueWithQuotes.length)
    );
  });
}

const IMG_TAG_START = /<img\b/gi;

function imgTagEnd(html: string, from: number): number {
  let index = from;
  while (index < html.length) {
    const char = html[index];
    if (char === ">") return index + 1;
    if (char === '"' || char === "'") {
      const close = html.indexOf(char, index + 1);
      if (close === -1) return -1;
      index = close + 1;
    } else {
      index += 1;
    }
  }
  return -1;
}

function replaceImgTags(
  html: string,
  replacer: (tag: string) => string,
): string {
  let result = "";
  let copiedUpTo = 0;
  IMG_TAG_START.lastIndex = 0;
  let start: RegExpExecArray | null;
  while ((start = IMG_TAG_START.exec(html))) {
    const end = imgTagEnd(html, start.index + start[0].length);
    if (end === -1) break;
    result += html.slice(copiedUpTo, start.index);
    result += replacer(html.slice(start.index, end));
    copiedUpTo = end;
    IMG_TAG_START.lastIndex = end;
  }
  return result + html.slice(copiedUpTo);
}

export function buildExportDocument(title: string, bodyHtml: string): string {
  return buildPrintDocument(title, bodyHtml);
}
