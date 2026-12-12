export function fuzzyScore(query: string, target: string): number {
  if (!query) return 1;
  const q = foldDiacritics(query.toLowerCase());
  const t = foldDiacritics(target.toLowerCase());
  if (q.length > t.length) return -1;

  let qi = 0;
  let score = 0;
  let prevMatched = -2;

  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] !== q[qi]) continue;
    score += 1;

    if (ti === 0 || !isWordChar(t[ti - 1])) {
      score += 2;
    }

    if (ti === prevMatched + 1) {
      score += 1;
    } else {
      if (prevMatched >= 0) {
        const gap = ti - prevMatched - 1;
        score -= gap;
      }
    }

    prevMatched = ti;
    qi += 1;
  }

  if (qi < q.length) return -1;
  return score;
}

export function fuzzyFilter<T>(
  query: string,
  items: T[],
  getLabel: (item: T) => string,
): T[] {
  if (!query) return items;
  const scored: { item: T; score: number }[] = [];
  for (const item of items) {
    const s = fuzzyScore(query, getLabel(item));
    if (s >= 1) scored.push({ item, score: s });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.map(({ item }) => item);
}

function isWordChar(c: string): boolean {
  return /[a-z0-9_]/i.test(c);
}

const SPECIAL_FOLDS: Record<string, string> = {
  "\u00df": "ss",
  "\u00e6": "ae",
  "\u0153": "oe",
  "\u00f8": "o",
  "\u0142": "l",
  "\u0111": "d",
  "\u00f0": "d",
  "\u0127": "h",
  "\u0131": "i",
  "\u00fe": "th",
};

const SPECIAL_PATTERN = new RegExp(
  `[${Object.keys(SPECIAL_FOLDS).join("")}]`,
  "g",
);

function foldDiacritics(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(SPECIAL_PATTERN, (c) => SPECIAL_FOLDS[c]);
}
