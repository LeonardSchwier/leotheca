import { HIGHLIGHT_COLOR_EMOJI, HIGHLIGHT_COLORS } from "../markdown/highlight";

export function highlightColorEmoji(color: string): string | undefined {
  const entry = Object.entries(HIGHLIGHT_COLOR_EMOJI).find(
    ([, name]) => name === color,
  );
  return entry?.[0];
}

export interface HighlightInsertion {
  text: string;
  caretOffset: number;
}

export function insertHighlightColor(
  body: string,
  color?: string,
): HighlightInsertion {
  const emoji = color ? highlightColorEmoji(color) : undefined;

  const stripped = body.replace(
    /^(\p{Extended_Pictographic}) ?/u,
    (match, lead) => (HIGHLIGHT_COLOR_EMOJI[lead] ? "" : match),
  );
  const text = emoji ? `==${emoji} ${stripped}==` : `==${stripped}==`;
  const caretOffset = emoji ? emoji.length + 3 : 2;
  return { text, caretOffset };
}

export const HIGHLIGHT_COLOR_CHOICES: readonly {
  color: string;
  label: string;
}[] = Object.freeze(
  HIGHLIGHT_COLORS.map((color) => ({
    color,
    label: color[0].toUpperCase() + color.slice(1),
  })),
);
