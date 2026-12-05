import { MAX_UI_ZOOM, MIN_UI_ZOOM, clamp } from "../settings/workspaceSettings";

export const UI_ZOOM_STEP = 10;

export type UiZoomAction = "in" | "out" | "reset";

export function zoomActionForKey(key: string): UiZoomAction | null {
  if (key === "+" || key === "=") return "in";
  if (key === "-") return "out";
  if (key === "0") return "reset";
  return null;
}

export function zoomActionForWheel(deltaY: number): UiZoomAction | null {
  if (deltaY < 0) return "in";
  if (deltaY > 0) return "out";
  return null;
}

export function nextUiZoom(current: number, action: UiZoomAction): number {
  if (action === "reset") return 100;
  const delta = action === "in" ? UI_ZOOM_STEP : -UI_ZOOM_STEP;
  return clamp(current + delta, MIN_UI_ZOOM, MAX_UI_ZOOM);
}
