import type { HeadingRecord } from "../markdown/headings";

export const LARGE_OUTLINE_THRESHOLD = 500;

export const VIRTUAL_ROW_HEIGHT_PX = 28;

export const VIRTUAL_OVERSCAN_ROWS = 8;

export function headingKeyId(heading: HeadingRecord): string {
  return `${heading.key} ${heading.occurrence}`;
}

export interface OutlineRowInfo {
  index: number;
  depth: number;
}

export function flattenVisibleRows(
  headings: HeadingRecord[],
  collapsedKeys: Set<string>,
  filterActive: boolean,
  visibleIndexes: Set<number> | null,
): OutlineRowInfo[] {
  const rows: OutlineRowInfo[] = [];

  function visit(index: number, depth: number) {
    if (filterActive && !visibleIndexes?.has(index)) return;
    const heading = headings[index];
    rows.push({ index, depth });
    const collapsed = !filterActive && collapsedKeys.has(headingKeyId(heading));
    if (collapsed) return;
    for (const childIndex of heading.childIndexes) visit(childIndex, depth + 1);
  }

  headings.forEach((heading, index) => {
    if (heading.parentIndex === undefined) visit(index, 0);
  });

  return rows;
}

export interface VirtualWindow {
  startIndex: number;
  endIndex: number;
  topSpacerHeight: number;
  bottomSpacerHeight: number;
}

export function computeVirtualWindow(
  rowCount: number,
  rowHeight: number,
  scrollTop: number,
  viewportHeight: number,
  overscan: number,
): VirtualWindow {
  if (rowCount === 0 || rowHeight <= 0) {
    return {
      startIndex: 0,
      endIndex: 0,
      topSpacerHeight: 0,
      bottomSpacerHeight: 0,
    };
  }
  const clampedScrollTop = Math.max(0, scrollTop);
  const firstVisible = Math.floor(clampedScrollTop / rowHeight);
  const visibleRowCount = Math.max(1, Math.ceil(viewportHeight / rowHeight));
  const startIndex = Math.max(0, firstVisible - overscan);
  const endIndex = Math.min(
    rowCount,
    firstVisible + visibleRowCount + overscan,
  );
  return {
    startIndex,
    endIndex,
    topSpacerHeight: startIndex * rowHeight,
    bottomSpacerHeight: (rowCount - endIndex) * rowHeight,
  };
}
