// Runs in the browser that scripts/previews.ts starts
import { boundsOf, createPreviewMap } from '../src/map';
import { PREVIEW_PADDING, PREVIEW_SIZE } from '../src/preview';
import { loadRoutes } from '../src/routes';

/** Drawn at twice the size, because the map shows more detail when zoomed in */
const ENLARGE = 2;

const send = (name: string, body: Blob | string) => fetch(`/save-preview/${name}`, { method: 'POST', body });

try {
  const container = document.getElementById('map')!;
  container.style.width = container.style.height = `${PREVIEW_SIZE * ENLARGE}px`;
  const map = await createPreviewMap(container);
  const ids = new URLSearchParams(location.search).getAll('id');
  for (const route of (await loadRoutes()).flat().filter(({ id }) => ids.includes(id))) {
    const idle = new Promise((resolve) => map.once('idle', resolve));
    map.fitBounds(boundsOf([route]), { padding: PREVIEW_PADDING * ENLARGE, animate: false });
    map.triggerRepaint();
    await idle;
    const image = await new Promise<Blob | null>((resolve) => map.getCanvas().toBlob(resolve, 'image/webp', 0.8));
    await send(route.id, image!);
  }
  await send('done', '');
} catch (error) {
  await send('done', String(error));
}
