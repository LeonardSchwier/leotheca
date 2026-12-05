import type { EditorState, Range } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";

export type TextDirection = "ltr" | "rtl";

const RTL_CHAR =
  /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Adlam}\p{Script=Hanifi_Rohingya}]/u;

const STRONG_LTR_CHAR = /\p{L}/u;

export function detectTextDirection(text: string): TextDirection {
  for (const char of text) {
    if (RTL_CHAR.test(char)) return "rtl";
    if (STRONG_LTR_CHAR.test(char)) return "ltr";
  }
  return "ltr";
}

const RTL_LINE_DECORATION = Decoration.line({
  attributes: { style: "direction: rtl; text-align: right;" },
});

interface SimpleRange {
  from: number;
  to: number;
}

export function buildTextDirectionDecorations(
  state: EditorState,
  visibleRanges: readonly SimpleRange[] = [{ from: 0, to: state.doc.length }],
): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  const seenLines = new Set<number>();

  for (const { from, to } of visibleRanges) {
    let pos = from;
    for (;;) {
      const line = state.doc.lineAt(pos);
      if (!seenLines.has(line.from)) {
        seenLines.add(line.from);
        if (detectTextDirection(line.text) === "rtl") {
          ranges.push(RTL_LINE_DECORATION.range(line.from));
        }
      }
      if (line.to >= to) break;
      pos = line.to + 1;
    }
  }

  return Decoration.set(ranges, true);
}

export const textDirectionExtension = [
  EditorView.perLineTextDirection.of(true),
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = buildTextDirectionDecorations(
          view.state,
          view.visibleRanges,
        );
      }
      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged) {
          this.decorations = buildTextDirectionDecorations(
            update.view.state,
            update.view.visibleRanges,
          );
        }
      }
    },
    { decorations: (instance) => instance.decorations },
  ),
];

const ATTRS = `(?:"[^"]*"|'[^']*'|[^>"'])*`;
const BLOCK_TAG_PATTERN = new RegExp(
  `<(p|li|h[1-6]|blockquote|td|th|dt|dd)\\b(?!${ATTRS}\\sdir=)(${ATTRS})>`,
  "gi",
);

export function addAutoTextDirection(html: string): string {
  return html.replace(
    BLOCK_TAG_PATTERN,
    (_match, tag: string, rest: string) => `<${tag} dir="auto"${rest}>`,
  );
}
