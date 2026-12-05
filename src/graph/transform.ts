import type { Point } from "./layout";

export interface Transform {
  offsetX: number;
  offsetY: number;
  scale: number;
}

export function screenToWorld(
  screenX: number,
  screenY: number,
  transform: Transform,
): Point {
  return {
    x: (screenX - transform.offsetX) / transform.scale,
    y: (screenY - transform.offsetY) / transform.scale,
  };
}

export function findNodeAtWorld(
  worldX: number,
  worldY: number,
  positions: Map<string, Point>,
  scale: number,
  hitRadius: number,
): string | null {
  for (const [path, pos] of positions) {
    if (Math.hypot(pos.x - worldX, pos.y - worldY) < hitRadius / scale)
      return path;
  }
  return null;
}

export function computeZoomTransform(
  screenX: number,
  screenY: number,
  newScale: number,
  base: Transform,
  minScale: number,
  maxScale: number,
): Transform {
  const world = screenToWorld(screenX, screenY, base);
  const scale = Math.min(maxScale, Math.max(minScale, newScale));
  return {
    scale,
    offsetX: screenX - world.x * scale,
    offsetY: screenY - world.y * scale,
  };
}
