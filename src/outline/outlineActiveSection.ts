import type { HeadingRecord } from "../markdown/headings";

export function activeHeadingIndex(
  headings: HeadingRecord[],
  cursorOffset: number,
): number | undefined {
  let result: number | undefined;
  for (let i = 0; i < headings.length; i++) {
    if (headings[i].sourceFrom > cursorOffset) break;
    result = i;
  }
  return result;
}

export function breadcrumbChain(
  headings: HeadingRecord[],
  activeIndex: number | undefined,
): HeadingRecord[] {
  if (activeIndex === undefined) return [];
  const chain: HeadingRecord[] = [];
  let current: number | undefined = activeIndex;
  while (current !== undefined) {
    chain.unshift(headings[current]);
    current = headings[current].parentIndex;
  }
  return chain;
}
