export const HIGHLIGHT_COLOR_EMOJI: Readonly<Record<string, string>> = {
  "\u{1F534}": "red",
  "\u{1F7E0}": "orange",
  "\u{1F7E2}": "green",
  "\u{1F535}": "blue",
  "\u{1F7E3}": "purple",
};

export const HIGHLIGHT_COLORS: readonly string[] = Object.freeze(
  Array.from(new Set(Object.values(HIGHLIGHT_COLOR_EMOJI))),
);

export interface DetectedHighlight {
  color?: string;
  text: string;
}

export function detectHighlightColor(content: string): DetectedHighlight {
  const firstCodePoint = content.codePointAt(0);
  if (firstCodePoint === undefined) return { text: content };

  const emojiChar = String.fromCodePoint(firstCodePoint);
  const color = HIGHLIGHT_COLOR_EMOJI[emojiChar];
  if (!color) return { text: content };

  const rest = content.slice(emojiChar.length);
  if (rest.trim() === "") return { text: content };

  return { color, text: rest };
}

export function highlightClassName(
  baseClass: string,
  color: string | undefined,
): string {
  return color ? `${baseClass} ${baseClass}-${color}` : baseClass;
}
