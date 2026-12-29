import '@fontsource-variable/figtree';
import './style.css';
import { renderDetail } from './detail';
import { el } from './dom';
import { CATEGORIES, type Category } from './gpx';
import { createMap, type RouteMap } from './map';
import { createOverview } from './overview';
import { createProfile } from './profile';
import { loadRoutes } from './routes';

const SITE_TITLE = document.title;
const byId = (id: string) => document.getElementById(id)!;
const panel = byId('panel');
const profileCard = byId('profile');

const tours = await loadRoutes();
const routes = tours.flat();
let overviewScroll = 0;
let overviewHash = '#/';

const overview = createOverview(
  tours,
  (visible) => map?.showOverview(visible, { fit: false }),
  (hovered) => map?.highlightRoutes(hovered),
);

let map: RouteMap | null = null;
try {
  map = createMap(
    byId('map'),
    (id) => overview.highlight(id),
    (id) => (location.hash = `#/tour/${encodeURIComponent(id)}`),
  );
} catch (error) {
  // Without WebGL the tours and profiles still work
  console.error('Could not create map:', error);
  byId('map').replaceChildren(
    el('p', { className: 'map-error' }, 'Die Karte konnte nicht gestartet werden. Sie braucht einen Browser mit WebGL.'),
  );
}

const profile = createProfile(
  profileCard,
  (point) => map?.highlightPosition(point?.lngLat ?? null),
  (slopeVisible) => map?.setSlopeVisible(slopeVisible),
);

/** Shows what the address asks for: #/tour/<id> for a tour, #/<category> or #/ for the overview. */
function navigate() {
  const id = location.hash.match(/^#\/tour\/(.+)$/)?.[1];
  const route = routes.find((r) => encodeURIComponent(r.id) === id);
  if (panel.contains(overview.element)) overviewScroll = panel.scrollTop;

  document.title = route ? `${route.name} – ${SITE_TITLE}` : SITE_TITLE;
  profileCard.hidden = !route;
  profile.showRoute(route ?? null);

  if (route) {
    const variants = tours.find((tour) => tour.includes(route))!;
    panel.replaceChildren(renderDetail(route, variants, overviewHash));
    panel.scrollTop = 0;
    map?.showRoute(route, variants);
  } else {
    const key = location.hash.slice(2);
    const category = Object.hasOwn(CATEGORIES, key) ? (key as Category) : null;
    overviewHash = `#/${category ?? ''}`;
    const visible = overview.setCategory(category);
    if (!panel.contains(overview.element)) {
      panel.replaceChildren(overview.element);
      panel.scrollTop = overviewScroll;
    }
    map?.showOverview(visible, { fit: true });
  }
}

window.addEventListener('hashchange', () => {
  const previousPage = panel.firstElementChild;
  navigate();
  if (panel.firstElementChild === previousPage) return;
  window.scrollTo(0, 0);
  // Tell keyboard and screen reader users that the page has changed
  const heading = panel.querySelector('h1')!;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
});
navigate();
