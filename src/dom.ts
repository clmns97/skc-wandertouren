/**
 * Creates an element. Children are added as text or nodes, never parsed as HTML.
 * Empty ones are skipped, so that optional parts can be written as `value && el(…)`.
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string | 0 | false | null | undefined)[]
): HTMLElementTagNameMap[K] {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children.filter((child): child is Node | string => !!child));
  return element;
}

const ICONS = {
  'skc-huette': '<path d="M4 20v-9l8-6 8 6v9zM10 20v-5h4v5"/>',
  huette: '<path d="M4 20v-9l8-6 8 6v9z"/>',
  gipfel: '<path d="M3 19 10 6l4 7 2-3 5 9z"/>',
  pass: '<path d="M2 18 7 7l5 7 5-7 5 11M12 18v3"/>',
  aussicht: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/>',
  see: '<path d="M2 9c3 0 3 2 5 2s3-2 5-2 3 2 5 2 2-2 5-2M2 15c3 0 3 2 5 2s3-2 5-2 3 2 5 2 2-2 5-2"/>',
  wasserfall: '<path d="M3 5h6v11M9 5h6M15 5v11M12 9v8M5 20c2 0 2-1.500 3.500-1.500S10.500 20 12 20s2-1.500 3.500-1.500S17 20 19 20"/>',
  einkehr: '<path d="M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-2 2-3 5-3 9h3"/>',
  parkplatz: '<path d="M9 20V5h4a4 4 0 0 1 0 8H9"/>',
  schild: '<path d="M12 3v18M12 5h6l3 3-3 3h-6M12 11H6l-3 3 3 3h6"/>',
  time: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/>',
  distance: '<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/>',
  speed: '<path d="M4.5 18a9 9 0 1 1 15 0M12 14l4-5"/>',
  up: '<path d="M6 18 18 6M9 6h9v9"/>',
  down: '<path d="M6 6l12 12M9 18h9V9"/>',
  back: '<path d="M20 12H4M10 6l-6 6 6 6"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3.5-3.5a4 4 0 0 0-5.7-5.7L12 6.300M14 10a4 4 0 0 0-5.700 0l-3.500 3.500a4 4 0 0 0 5.700 5.700L12 17.700"/>',
  fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
};

/** A drawing for decoration. `content` is parsed as SVG, so it must not contain foreign text. */
export function drawing(size: number, content: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = content;
  return svg;
}

export function icon(name: keyof typeof ICONS): SVGSVGElement {
  const svg = drawing(24, ICONS[name]);
  svg.setAttribute('class', 'icon');
  return svg;
}

/** A small square that explains a colour. */
export function swatch(color: string): HTMLElement {
  const element = el('span', { className: 'swatch' });
  element.style.background = color;
  return element;
}
