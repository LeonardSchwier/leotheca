import katexCss from "katex/dist/katex.min.css?inline";
import { inlineLocalImages } from "./exportNoteHtml";
import { buildPrintDocument, printNoteHtml } from "./printNote";

const MAX_FILE_NAME_LENGTH = 120;

const FILE_NAME_RESERVED_CHARACTERS = new Set('\\/:*?"<>|');
const LAST_C0_CONTROL_CODE = 0x1f;
const DELETE_CODE = 0x7f;

function isFileNameUnsafe(character: string): boolean {
  const code = character.charCodeAt(0);
  return (
    code <= LAST_C0_CONTROL_CODE ||
    code === DELETE_CODE ||
    FILE_NAME_RESERVED_CHARACTERS.has(character)
  );
}

function replaceFileNameUnsafeCharacters(title: string): string {
  return Array.from(title, (character) =>
    isFileNameUnsafe(character) ? " " : character,
  ).join("");
}

export function pdfFileName(title: string): string {
  const cleaned = replaceFileNameUnsafeCharacters(title)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FILE_NAME_LENGTH)
    .trim();
  if (!cleaned || /^\.+$/.test(cleaned)) return "note";
  return cleaned;
}

const PDF_STYLESHEET = `
  @page { size: A4; margin: 2cm; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { max-width: none; margin: 0; padding: 0; background: #fff; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; overflow: visible; }
  img { max-height: 24cm; object-fit: contain; }
  svg { max-width: 100%; height: auto; background: #fff; break-inside: avoid; page-break-inside: avoid; }
  .katex-display { overflow: visible; break-inside: avoid; page-break-inside: avoid; }
  table { table-layout: auto; overflow-wrap: anywhere; }
  details > :not(summary) { display: block; }
  .block-link-copy, .mermaid-placeholder:empty { display: none; }
`;

export function buildPdfDocument(title: string, bodyHtml: string): string {
  return buildPrintDocument(pdfFileName(title), bodyHtml, {
    extraCss: `${katexCss}\n${PDF_STYLESHEET}`,
  });
}

export function waitForPrintAssets(
  win: Window,
  timeoutMs = 5000,
): Promise<void> {
  const tasks: Array<Promise<unknown>> = [];
  try {
    const doc = win.document;
    for (const img of Array.from(doc.images ?? [])) {
      if (img.complete) continue;
      tasks.push(
        new Promise<void>((resolve) => {
          img.addEventListener("load", () => resolve());
          img.addEventListener("error", () => resolve());
        }),
      );
    }
    const fontsReady = (
      doc as Document & { fonts?: { ready?: Promise<unknown> } }
    ).fonts?.ready;
    if (fontsReady)
      tasks.push(Promise.resolve(fontsReady).catch(() => undefined));
  } catch {
    return Promise.resolve();
  }
  if (tasks.length === 0) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    void Promise.all(tasks).then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      () => {
        clearTimeout(timer);
        resolve();
      },
    );
  });
}

export interface ExportNotePdfDeps {
  workspaceRoot?: string | null;
  inline?: (html: string) => Promise<string>;
  print?: typeof printNoteHtml;
}

export async function exportNotePdf(
  title: string,
  bodyHtml: string,
  deps: ExportNotePdfDeps = {},
): Promise<void> {
  const {
    workspaceRoot,
    inline = (html) => inlineLocalImages(html, { workspaceRoot }),
    print = printNoteHtml,
  } = deps;
  let html = bodyHtml;
  try {
    html = await inline(bodyHtml);
  } catch {}
  await print(pdfFileName(title), html, {
    buildDocument: buildPdfDocument,
    waitForAssets: waitForPrintAssets,
  });
}
