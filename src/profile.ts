import { bisector, extent } from 'd3-array';
import { axisBottom, axisLeft } from 'd3-axis';
import { scaleLinear } from 'd3-scale';
import { select } from 'd3-selection';
import { area, line } from 'd3-shape';
import { formatDecimal, formatNumber } from './format';
import type { ProfilePoint, Route } from './gpx';
import { el } from './dom';
import type { Stop } from './places';
import { SLOPE_CLASSES, slopeRuns, type ColorRun } from './slope';
import { WAY_TYPES, wayRuns, waySectionsOf } from './ways';

/** What the route and the profile can be coloured by */
const COLORINGS = [
  {
    label: 'Steigung',
    title: 'Route und Profil nach Steigung einfärben',
    classes: [...SLOPE_CLASSES],
    runs: (route: Route) => slopeRuns(route.profile),
  },
  {
    label: 'Wegtyp',
    title: 'Route und Profil nach Wegtyp einfärben',
    classes: Object.values(WAY_TYPES),
    runs: (route: Route) => wayRuns(route.profile, waySectionsOf(route.id)),
  },
];

const HEIGHT = 170;
const MARGIN = { top: 12, right: 16, bottom: 28, left: 56 };
/** Keeps nearly flat routes from looking mountainous */
const MIN_ELEVATION_SPAN = 100;
/** The name of a place is shown this close to it */
const STOP_LABEL_KM = 0.12;

export interface ElevationProfile {
  showRoute(route: Route | null): void;
}

export function createProfile(
  container: HTMLElement,
  onHover: (point: ProfilePoint | null) => void,
  /** Gets the coloured stretches, or none if the route has a single colour */
  onColoring: (runs: ColorRun[]) => void,
): ElevationProfile {
  const readout = el('span', { className: 'readout' });
  const chart = el('div', { className: 'chart' });
  const legend = el('ul', { className: 'color-legend' });
  let coloring: (typeof COLORINGS)[number] | null = null;
  const toggles = COLORINGS.map((option) => {
    const button = el('button', { type: 'button', className: 'button small', title: option.title }, option.label);
    button.addEventListener('click', () => {
      coloring = coloring === option ? null : option;
      draw();
    });
    return button;
  });
  container.replaceChildren(
    el('div', { className: 'profile-header' }, el('h2', {}, 'Höhenprofil'), readout, legend, el('div', { className: 'color-toggles' }, ...toggles)),
    chart,
  );

  let route: Route | null = null;
  let drawnWidth = 0;

  function draw() {
    const width = chart.clientWidth;
    drawnWidth = width;
    readout.textContent = '';
    onHover(null);

    const points = route?.profile ?? [];
    const stops: Stop[] = route?.stops ?? [];
    const runs = route && coloring ? coloring.runs(route) : [];
    COLORINGS.forEach((option, i) => {
      toggles[i]!.setAttribute('aria-pressed', String(option === coloring));
      toggles[i]!.hidden = !route || option.runs(route).length === 0;
    });
    legend.replaceChildren(
      ...(coloring?.classes ?? [])
        .filter(({ label }) => runs.some((run) => run.label === label))
        .map(({ label, color }) => {
          const swatch = el('span', { className: 'swatch' });
          swatch.style.background = color;
          return el('li', {}, swatch, label);
        }),
    );
    legend.hidden = runs.length === 0;
    onColoring(runs);

    if (points.length < 2) {
      chart.replaceChildren(el('p', { className: 'empty' }, 'Keine Höhendaten für diese Route'));
      return;
    }
    chart.replaceChildren();
    if (width <= MARGIN.left + MARGIN.right) return;

    const [low, high] = extent(points, (p) => p.elevation) as [number, number];
    const padding = Math.max(0, MIN_ELEVATION_SPAN - (high - low)) / 2;
    const x = scaleLinear([0, points.at(-1)!.km], [MARGIN.left, width - MARGIN.right]);
    const y = scaleLinear([low - padding, high + padding], [HEIGHT - MARGIN.bottom, MARGIN.top]).nice(4);

    const svg = select(chart)
      .append('svg')
      .attr('width', width)
      .attr('height', HEIGHT)
      .attr('tabindex', 0)
      .attr('role', 'img')
      .attr(
        'aria-label',
        `Höhe zwischen ${formatNumber(Math.round(low))} und ${formatNumber(Math.round(high))} Metern auf ` +
          `${formatDecimal(points.at(-1)!.km)} km. Mit den Pfeiltasten entlang der Route bewegen.`,
      );

    svg
      .append('g')
      .attr('class', 'axis grid')
      .attr('transform', `translate(${MARGIN.left},0)`)
      .call(
        axisLeft(y)
          .ticks(4)
          .tickSize(-(width - MARGIN.left - MARGIN.right))
          .tickPadding(8)
          .tickFormat((d) => `${formatNumber(Number(d))} m`),
      );
    svg
      .append('g')
      .attr('class', 'axis')
      .attr('transform', `translate(0,${HEIGHT - MARGIN.bottom})`)
      .call(
        axisBottom(x)
          .ticks(Math.max(2, Math.floor(width / 100)))
          .tickSizeOuter(0)
          .tickFormat((d) => `${formatNumber(Number(d))} km`),
      );

    const areaPath = area<ProfilePoint>()
      .x((p) => x(p.km))
      .y0(HEIGHT - MARGIN.bottom)
      .y1((p) => y(p.elevation));
    const linePath = line<ProfilePoint>()
      .x((p) => x(p.km))
      .y((p) => y(p.elevation));
    for (const run of runs.length > 0 ? runs : [{ color: route!.color, points }]) {
      svg.append('path').attr('class', 'profile-area').style('fill', run.color).attr('d', areaPath(run.points));
      svg.append('path').attr('class', 'profile-line').style('stroke', run.color).attr('d', linePath(run.points));
    }

    const nearest = bisector((p: ProfilePoint) => p.km).center;
    svg
      .selectAll('.profile-stop')
      .data(stops)
      .join('circle')
      .attr('class', 'profile-stop')
      .attr('r', 4)
      .attr('cx', ({ km }) => x(km))
      .attr('cy', ({ km }) => y(points[nearest(points, km)]!.elevation));

    const cursor = svg.append('g').attr('class', 'cursor').attr('display', 'none');
    cursor.append('line').attr('y1', MARGIN.top).attr('y2', HEIGHT - MARGIN.bottom);
    const dot = cursor.append('circle').attr('r', 5);

    let index: number | null = null;
    const moveTo = (next: number | null) => {
      index = next;
      const point = next === null ? undefined : points[next];
      cursor.attr('display', point ? null : 'none');
      const stop = point && stops.find(({ km }) => Math.abs(km - point.km) < STOP_LABEL_KM);
      const wayType = coloring?.label === 'Wegtyp' && point && runs.find((run) => run.points.at(-1)!.km >= point.km)?.label;
      readout.textContent = point
        ? [
            `${formatDecimal(point.km)} km`,
            `${formatNumber(Math.round(point.elevation))} m`,
            wayType || `${formatNumber(Math.round(point.slope))} %`,
            ...(stop ? [stop.place.name] : []),
          ].join(' · ')
        : '';
      if (point) {
        cursor.attr('transform', `translate(${x(point.km)},0)`);
        dot.attr('cy', y(point.elevation));
      }
      onHover(point ?? null);
    };

    const node = svg.node()!;
    const followPointer = (event: PointerEvent) =>
      moveTo(nearest(points, x.invert(event.clientX - node.getBoundingClientRect().left)));
    node.addEventListener('pointerdown', followPointer);
    node.addEventListener('pointermove', followPointer);
    node.addEventListener('pointerleave', () => moveTo(null));
    node.addEventListener('blur', () => moveTo(null));
    node.addEventListener('keydown', (event) => {
      const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (direction === 0) return;
      event.preventDefault();
      const step = Math.max(1, Math.round(points.length / 100));
      const next = index === null ? 0 : index + direction * step;
      moveTo(Math.min(points.length - 1, Math.max(0, next)));
    });
  }

  new ResizeObserver(() => {
    if (chart.clientWidth !== drawnWidth) draw();
  }).observe(chart);

  return {
    showRoute(next) {
      route = next;
      draw();
    },
  };
}
