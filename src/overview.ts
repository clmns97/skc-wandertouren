import { el, icon } from './dom';
import { ELEVATION_STEP, filterRoutes, LENGTH_STEP, openFilters } from './filters';
import { formatDuration, formatNumber } from './format';
import { CATEGORIES, type Category, type Route } from './gpx';
import { rangeFilter } from './range';

const THUMBNAIL_SIZE = 72;

/** The shape of the route as a small drawing. */
function thumbnail(route: Route): SVGSVGElement {
  const points = route.lines.flat();
  // Degrees of longitude get shorter towards the poles
  const stretch = Math.cos((route.start[1] * Math.PI) / 180);
  const xs = points.map((p) => p[0]! * stretch);
  const ys = points.map((p) => -p[1]!);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const padding = 10;
  const scale = (THUMBNAIL_SIZE - 2 * padding) / (Math.max(right - left, bottom - top) || 1);
  const project = (p: number[]) => {
    const x = THUMBNAIL_SIZE / 2 + (p[0]! * stretch - (left + right) / 2) * scale;
    const y = THUMBNAIL_SIZE / 2 + (-p[1]! - (top + bottom) / 2) * scale;
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  };

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${THUMBNAIL_SIZE} ${THUMBNAIL_SIZE}`);
  svg.setAttribute('class', 'thumbnail');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', route.lines.map((line) => `M${line.map(project).join('L')}`).join(''));
  path.style.stroke = route.color;
  svg.append(path);
  return svg;
}

export const subtitle = (route: Route) =>
  `${CATEGORIES[route.category]} · ${route.isLoop ? 'Rundtour' : 'Streckentour'}`;

export const difficultyBadge = ({ difficulty }: Route) =>
  difficulty && el('span', { className: `badge ${difficulty}` }, difficulty);

/** An icon with a value. The label is there for tooltips and screen readers. */
export function stat(name: Parameters<typeof icon>[0], label: string, value: string): HTMLElement {
  return el(
    'span',
    { className: 'stat', title: label },
    icon(name),
    el('span', { className: 'visually-hidden' }, `${label}: `),
    value,
  );
}

export const walkingStat = ({ walkingMinutes, timeEstimated }: Route) =>
  stat('time', timeEstimated ? 'Gehzeit (geschätzt)' : 'Gehzeit', `${timeEstimated ? 'ca. ' : ''}${formatDuration(walkingMinutes)}`);

function card(route: Route, onHover: (route: Route | null) => void): HTMLElement {
  const link = el(
    'a',
    { className: 'tour-card', href: `#/tour/${encodeURIComponent(route.id)}` },
    thumbnail(route),
    el(
      'div',
      {},
      el('h3', {}, route.name, difficultyBadge(route)),
      el('p', { className: 'muted' }, subtitle(route)),
      route.description && el('p', { className: 'teaser' }, route.description),
      el(
        'p',
        { className: 'stats' },
        walkingStat(route),
        stat('distance', 'Länge', `${formatNumber(route.length)} km`),
        stat('up', 'Anstieg', `${formatNumber(route.elevationGain)} m`),
      ),
    ),
  );
  link.dataset.id = route.id;
  for (const type of ['mouseenter', 'focus']) link.addEventListener(type, () => onHover(route));
  for (const type of ['mouseleave', 'blur']) link.addEventListener(type, () => onHover(null));
  return link;
}

export interface Overview {
  element: HTMLElement;
  /** Selects a category and returns the routes that match all filters. */
  setCategory(category: Category | null): Route[];
  /** Marks the card of a route that is hovered on the map. */
  highlight(id: string | null): void;
}

export function createOverview(
  routes: Route[],
  onFilter: (visible: Route[]) => void,
  onHover: (route: Route | null) => void,
): Overview {
  let filters = openFilters(routes);
  const count = el('p', { className: 'muted' });
  count.setAttribute('aria-live', 'polite');
  const list = el('div', { className: 'tour-list' });
  const controls = el('div', { className: 'filters' });
  const reset = el('button', { type: 'button', className: 'text-link' }, 'Zurücksetzen');

  const update = () => {
    const visible = filterRoutes(routes, filters);
    count.textContent = `${visible.length < routes.length ? `${visible.length} von ` : ''}${routes.length} Touren`;
    reset.hidden = JSON.stringify(filters) === JSON.stringify(openFilters(routes));
    const emptyMessage = routes.length === 0 ? 'Keine Touren vorhanden' : 'Keine Tour passt zu den Filtern';
    list.replaceChildren(...visible.map((route) => card(route, onHover)));
    if (visible.length === 0) list.append(el('p', { className: 'empty' }, emptyMessage));
    return visible;
  };

  const slider = (key: 'length' | 'elevationGain', label: string, unit: string, step: number) =>
    rangeFilter(label, unit, filters[key], step, (range) => {
      filters[key] = range;
      onFilter(update());
    });
  const renderControls = () => {
    const loopsOnly = el('input', { type: 'checkbox' });
    loopsOnly.addEventListener('change', () => {
      filters.loopsOnly = loopsOnly.checked;
      onFilter(update());
    });
    controls.replaceChildren(
      slider('length', 'Länge', 'km', LENGTH_STEP),
      slider('elevationGain', 'Anstieg', 'm', ELEVATION_STEP),
      el('label', {}, loopsOnly, 'Nur Rundtouren'),
    );
  };
  reset.addEventListener('click', () => {
    filters = openFilters(routes);
    renderControls();
    onFilter(update());
    location.hash = '#/';
  });
  renderControls();

  // Links rather than buttons, so that a category can be shared and linked to
  const tab = (key: Category | null, label: string, matching: Route[]) => {
    const link = el('a', { href: `#/${key ?? ''}` }, `${label} `, el('span', {}, String(matching.length)));
    link.dataset.category = key ?? '';
    return link;
  };
  const tabs = el('nav', { className: 'categories', ariaLabel: 'Kategorien' }, tab(null, 'Alle', routes));
  for (const [key, label] of Object.entries(CATEGORIES)) {
    const matching = routes.filter((route) => route.category === key);
    if (matching.length > 0) tabs.append(tab(key as Category, label, matching));
  }

  return {
    element: el(
      'div',
      {},
      el('h1', {}, 'Unsere Touren'),
      tabs,
      controls,
      el('div', { className: 'result-line' }, count, reset),
      list,
    ),
    setCategory(category) {
      filters.category = category;
      for (const link of tabs.querySelectorAll('a')) {
        link.ariaCurrent = link.dataset.category === (category ?? '') ? 'true' : null;
      }
      return update();
    },
    highlight(id) {
      for (const item of list.querySelectorAll<HTMLElement>('.tour-card')) {
        item.classList.toggle('active', item.dataset.id === id);
      }
    },
  };
}
