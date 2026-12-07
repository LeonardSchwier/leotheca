export interface TextChange {
  from: number;
  to: number;
  insert: string;
}

export function minimalChange(oldText: string, newText: string): TextChange {
  const maxCommon = Math.min(oldText.length, newText.length);

  let start = 0;
  while (start < maxCommon && oldText[start] === newText[start]) start++;

  let oldEnd = oldText.length;
  let newEnd = newText.length;
  while (
    oldEnd > start &&
    newEnd > start &&
    oldText[oldEnd - 1] === newText[newEnd - 1]
  ) {
    oldEnd--;
    newEnd--;
  }

  return { from: start, to: oldEnd, insert: newText.slice(start, newEnd) };
}
