// Runs in the browser that scripts/previews.ts starts
import { gpx } from '@tmcw/togeojson';
import type { LineString } from 'geojson';
import { createPreviewMap } from '../src/map';
import { PREVIEW_SIZE, previewView } from '../src/preview';

/** Drawn at twice the size, because the map shows more detail when zoomed in */
const ENLARGE = 2;
const TILE_SIZE = 512;

const container = document.getElementById('map')!;
container.style.width = container.style.height = `${PREVIEW_SIZE * ENLARGE}px`;
const map = await createPreviewMap(container);

async function render(gpxText: string): Promise<string> {
  const track = gpx(new DOMParser().parseFromString(gpxText, 'text/xml'));
  const lines = track.features.flatMap(({ geometry }) =>
    geometry?.type === 'MultiLineString' ? geometry.coordinates : [(geometry as LineString).coordinates],
  );
  const { center, scale } = previewView(lines);
  const idle = new Promise((resolve) => map.once('idle', resolve));
  map.jumpTo({ center, zoom: Math.log2((scale * ENLARGE) / TILE_SIZE) });
  map.triggerRepaint();
  await idle;
  return map.getCanvas().toDataURL('image/webp', 0.8);
}
Object.assign(window, { render });
