export const NARROW_VIEWPORT_MAX_WIDTH = 720;

export function isNarrowViewport(viewportWidth: number): boolean {
  return viewportWidth <= NARROW_VIEWPORT_MAX_WIDTH;
}
