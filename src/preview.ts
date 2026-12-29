import type { Position } from 'geojson';

/** Width and height of a preview in CSS pixels */
export const PREVIEW_SIZE = 120;
const PADDING = 12;

/** Web Mercator like the map, with the whole world being 1 wide. */
function project([lng, lat]: Position): [number, number] {
  const angle = (lat! * Math.PI) / 180;
  return [(lng! + 180) / 360, (1 - Math.asinh(Math.tan(angle)) / Math.PI) / 2];
}

/**
 * The section of the map that a preview shows. Both the images made by
 * scripts/previews.ts and the route drawn on top use it, so that they match.
 */
export function previewView(lines: Position[][]) {
  const points = lines.flat().map(project);
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [x, y] = [(left + right) / 2, (top + bottom) / 2];
  /** Pixels for the whole world */
  const scale = (PREVIEW_SIZE - 2 * PADDING) / (Math.max(right - left, bottom - top) || 1e-6);
  return {
    center: [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI] as [number, number],
    scale,
    toPixel(point: Position): [number, number] {
      const [px, py] = project(point);
      return [PREVIEW_SIZE / 2 + (px - x) * scale, PREVIEW_SIZE / 2 + (py - y) * scale];
    },
  };
}
