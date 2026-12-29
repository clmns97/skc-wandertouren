import { el, icon } from './dom';
import { ELEVATION_STEP, filterRoutes, LENGTH_STEP, openFilters } from './filters';
import { formatDecimal, formatDuration, formatNumber } from './format';
import { CATEGORIES, type Category, type Route } from './gpx';
import { PREVIEW_SIZE, previewView } from './preview';
import { rangeFilter } from './range';

const previews = import.meta.glob<string>('../data/previews/*.webp', { eager: true, query: '?url', import: 'default' });

/** The route on a small map. Without an image of the map, only the route is shown. */
function thumbnail(route: Route): HTMLElement {
  const { toPixel } = previewView(route.lines);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${PREVIEW_SIZE} ${PREVIEW_SIZE}`);
  const d = route.lines.map((line) => `M${line.map((p) => toPixel(p).map((n) => n.toFixed(1)).join(' ')).join('L')}`).join('');
  for (const [className, color] of [['casing', '#fff'], ['', route.color]] as const) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('class', className);
    path.setAttribute('d', d);
    path.style.stroke = color;
    svg.append(path);
  }
  const src = previews[`../data/previews/${route.id}.webp`];
  const element = el('div', { className: 'thumbnail' }, src && el('img', { src, alt: '', loading: 'lazy' }));
  element.setAttribute('aria-hidden', 'true');
  element.append(svg);
  return element;
}

export const tourHref = ({ id }: Route) => `#/tour/${encodeURIComponent(id)}`;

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

export const walkingStat = (...routes: Route[]) => {
  const estimated = routes.some((route) => route.timeEstimated);
  const time = span(routes.map((route) => route.walkingMinutes), formatDuration);
  return stat('time', estimated ? 'Gehzeit (geschätzt)' : 'Gehzeit', `${estimated ? 'ca. ' : ''}${time}`);
};

/** From the smallest to the largest value, such as "10,6–15,2 km". */
function span(values: number[], format: (value: number) => string): string {
  const [min, max] = [format(Math.min(...values)), format(Math.max(...values))];
  return min === max ? min : `${min.replace(/ \S+$/, '')}–${max}`;
}

/** The card of a tour, or of all variants of one. It leads to the first that matches the filters. */
function card(variants: Route[], target: Route, onHover: (routes: Route[]) => void): HTMLElement {
  const several = variants.length > 1;
  const teaser = several ? variants.map((route) => route.variant ?? route.name).join(' oder ') : target.description;
  const link = el(
    'a',
    { className: 'tour-card', href: tourHref(target) },
    thumbnail(target),
    el(
      'div',
      {},
      el('h3', {}, (several && target.group) || target.name, !several && difficultyBadge(target)),
      el('p', { className: 'muted' }, subtitle(target), several && ` · ${variants.length}\u00a0Varianten`),
      teaser && el('p', { className: 'teaser' }, teaser),
      el(
        'p',
        { className: 'stats' },
        walkingStat(...variants),
        stat('distance', 'Länge', span(variants.map((route) => route.length), (km) => `${formatDecimal(km)} km`)),
        stat('up', 'Anstieg', span(variants.map((route) => route.elevationGain), (m) => `${formatNumber(m)} m`)),
      ),
    ),
  );
  for (const type of ['mouseenter', 'focus']) link.addEventListener(type, () => onHover(variants));
  for (const type of ['mouseleave', 'blur']) link.addEventListener(type, () => onHover([]));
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
  /** Each tour with its variants */
  tours: Route[][],
  onFilter: (visible: Route[]) => void,
  onHover: (routes: Route[]) => void,
): Overview {
  const routes = tours.flat();
  let filters = openFilters(routes);
  let cards: { element: HTMLElement; variants: Route[] }[] = [];
  const count = el('p', { className: 'muted' });
  count.setAttribute('aria-live', 'polite');
  const list = el('div', { className: 'tour-list' });
  const controls = el('div', { className: 'filters' });
  const reset = el('button', { type: 'button', className: 'text-link' }, 'Zurücksetzen');

  const update = () => {
    const visible = filterRoutes(routes, filters);
    // A tour stays in the list as long as one of its variants matches
    cards = tours.flatMap((variants) => {
      const target = variants.find((route) => visible.includes(route));
      return target ? [{ element: card(variants, target, onHover), variants }] : [];
    });
    count.textContent = `${cards.length < tours.length ? `${cards.length} von ` : ''}${tours.length} Touren`;
    reset.hidden = JSON.stringify(filters) === JSON.stringify(openFilters(routes));
    const emptyMessage = routes.length === 0 ? 'Keine Touren vorhanden' : 'Keine Tour passt zu den Filtern';
    list.replaceChildren(...cards.map(({ element }) => element));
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
  const tab = (key: Category | null, label: string, matching: Route[][]) => {
    const link = el('a', { href: `#/${key ?? ''}` }, `${label} `, el('span', {}, String(matching.length)));
    link.dataset.category = key ?? '';
    return link;
  };
  const tabs = el('nav', { className: 'categories', ariaLabel: 'Kategorien' }, tab(null, 'Alle', tours));
  for (const [key, label] of Object.entries(CATEGORIES)) {
    const matching = tours.filter((variants) => variants[0]!.category === key);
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
      for (const { element, variants } of cards) {
        element.classList.toggle('active', variants.some((route) => route.id === id));
      }
    },
  };
}
