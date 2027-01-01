import type { Extension } from "@codemirror/state";
import { linter, lintGutter, type Diagnostic } from "@codemirror/lint";
import type { EditorView } from "@codemirror/view";

import nspell from "nspell";

export interface SpellCheckResult {
  from: number;
  to: number;
  word: string;
}

export interface SpellChecker {
  isCorrect(word: string): boolean;
}

export function checkSpelling(
  text: string,
  lineOffset: number,
  checker: SpellChecker,
): SpellCheckResult[] {
  const results: SpellCheckResult[] = [];
  const wordPattern = /\p{L}[\p{L}\p{N}'-]*\p{L}|\p{L}/gu;
  let match: RegExpExecArray | null;
  while ((match = wordPattern.exec(text)) !== null) {
    const word = match[0];
    if (/^\d+$/.test(word)) continue;
    if (!checker.isCorrect(word)) {
      results.push({
        from: lineOffset + match.index,
        to: lineOffset + match.index + word.length,
        word,
      });
    }
  }
  return results;
}

export function createNspellChecker(
  affContent: string,
  dicContent: string,
): SpellChecker | null {
  if (!affContent || !dicContent) return null;
  try {
    const checker = nspell(affContent, dicContent);
    return {
      isCorrect(word: string): boolean {
        return checker.correct(word);
      },
    };
  } catch {
    return null;
  }
}

export function spellCheckExtension(
  createChecker: () => SpellChecker | null,
  enabled: boolean,
): Extension {
  if (!enabled) return [];

  let cachedChecker: SpellChecker | null = null;
  function getChecker(): SpellChecker | null {
    if (cachedChecker) return cachedChecker;
    try {
      cachedChecker = createChecker();
    } catch {
      cachedChecker = null;
    }
    return cachedChecker;
  }

  function toDiagnostics(results: SpellCheckResult[]): Diagnostic[] {
    return results.map((r) => ({
      from: r.from,
      to: r.to,
      severity: "info" as const,
      message: `Misspelled word: ${r.word}`,
      source: "spellcheck",
    }));
  }

  const fencePattern = /^\s*(```|~~~)/;

  async function lintSource(view: EditorView): Promise<Diagnostic[]> {
    const checker = getChecker();
    if (!checker) return [];

    const diagnostics: Diagnostic[] = [];
    let inFence = false;

    for (let line = 1; line <= view.state.doc.lines; line++) {
      const lineObj = view.state.doc.line(line);
      const text = lineObj.text;

      if (fencePattern.test(text)) {
        inFence = !inFence;
        continue;
      }
      if (inFence) {
        continue;
      }

      if (/^\s*(https?:\/\/|www\.)/.test(text)) {
        continue;
      }

      const textWithoutUrls = text.replace(
        /\b(https?:\/\/[^\s]+|www\.[^\s]+)/gi,
        (match) => " ".repeat(match.length),
      );
      const results = checkSpelling(textWithoutUrls, lineObj.from, checker);
      diagnostics.push(...toDiagnostics(results));
    }

    return diagnostics;
  }

  return [linter(lintSource, { delay: 800 }), lintGutter()];
}
