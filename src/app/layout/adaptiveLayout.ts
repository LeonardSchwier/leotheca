export type LayoutClass = "compact" | "medium" | "wide" | "expanded";

export const LAYOUT_BREAKPOINTS = {
  mediumMin: 720,
  wideMin: 1100,
  expandedMin: 1280,
} as const;

export function classifyLayout(viewportWidth: number): LayoutClass {
  if (viewportWidth >= LAYOUT_BREAKPOINTS.expandedMin) return "expanded";
  if (viewportWidth >= LAYOUT_BREAKPOINTS.wideMin) return "wide";
  if (viewportWidth >= LAYOUT_BREAKPOINTS.mediumMin) return "medium";
  return "compact";
}

export function showsActivityRail(layoutClass: LayoutClass): boolean {
  return layoutClass !== "compact";
}

export function navigationPanelOverlays(layoutClass: LayoutClass): boolean {
  return layoutClass === "medium";
}
