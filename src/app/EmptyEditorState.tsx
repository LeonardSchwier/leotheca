import { useMemo } from "preact/hooks";
import { pickRandomQuote } from "./inspirationQuotes";

export function EmptyEditorState() {
  const quote = useMemo(() => pickRandomQuote(), []);
  return (
    <div class="empty-hint editor-empty">
      <p class="editor-empty-quote">&ldquo;{quote.text}&rdquo;</p>
      <p class="editor-empty-author">{quote.author}</p>
    </div>
  );
}
