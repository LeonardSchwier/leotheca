export function trimTrailingNewlines(text: string): string {
  let end = text.length;
  while (end > 0) {
    const last = text.charCodeAt(end - 1);
    if (last === 10) {
      end -= end > 1 && text.charCodeAt(end - 2) === 13 ? 2 : 1;
    } else {
      break;
    }
  }
  return end === text.length ? text : text.slice(0, end);
}
