import type { Position } from 'geojson';

/** Width and height of a preview in CSS pixels */
export const PREVIEW_SIZE = 120;
export const PREVIEW_PADDING = 12;

/** Web Mercator like the map, with the whole world being 1 wide. */
function project([lng, lat]: Position): [number, number] {
  const angle = (lat! * Math.PI) / 180;
  return [(lng! + 180) / 360, (1 - Math.asinh(Math.tan(angle)) / Math.PI) / 2];
}

/**
 * Turns coordinates into pixels of the preview. It must place a route like
 * `fitBounds` does for the images made by scripts/previews.ts, so that they match.
 */
export function previewProjection(lines: Position[][]): (point: Position) => [number, number] {
  const points = lines.flat().map(project);
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = (PREVIEW_SIZE - 2 * PREVIEW_PADDING) / (Math.max(right - left, bottom - top) || 1e-6);
  return (point) => {
    const [x, y] = project(point);
    return [PREVIEW_SIZE / 2 + (x - (left + right) / 2) * scale, PREVIEW_SIZE / 2 + (y - (top + bottom) / 2) * scale];
  };
}
