// Also used by scripts/trail-marks.ts, so this file must not import anything from the app

/** Inflected for masculine, feminine and neuter nouns by adding a letter */
const COLORS: Record<string, { name: string; hex: string }> = {
  red: { name: 'Rot', hex: '#d3222a' },
  blue: { name: 'Blau', hex: '#1c5fc4' },
  yellow: { name: 'Gelb', hex: '#f4c400' },
  green: { name: 'Grün', hex: '#1d8a3e' },
};

/** The signs of the Club Vosgien, drawn in a square of 24 by 24 */
const SHAPES: Record<string, { name: string; ending: string; path: string }> = {
  rectangle: { name: 'Rechteck', ending: 'es', path: 'M3 7h18v10H3z' },
  triangle: { name: 'Dreieck', ending: 'es', path: 'M12 4 21 20H3z' },
  cross: { name: 'Kreuz', ending: 'es', path: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z' },
  x: { name: 'Andreaskreuz', ending: 'es', path: 'M7 3l5 5 5-5 4 4-5 5 5 5-4 4-5-5-5 5-4-4 5-5-5-5z' },
  dot: { name: 'Punkt', ending: 'er', path: 'M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16z' },
  circle: {
    name: 'Ring',
    ending: 'er',
    path: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zM12 8a4 4 0 1 1 0 8 4 4 0 1 1 0-8z',
  },
  diamond: { name: 'Raute', ending: 'e', path: 'M12 5l10 7-10 7L2 12z' },
};

export interface Mark {
  label: string;
  /** Of the line on the map */
  color: string;
  /** Contents of an SVG with the size of 24 by 24 */
  svg: string;
}

/**
 * Reads a sign in the notation of OpenStreetMap, e.g. "red:white:red_triangle".
 * Returns undefined for signs that are not known here.
 * https://wiki.openstreetmap.org/wiki/Key:osmc:symbol
 */
export function parseMark(symbol: string): Mark | undefined {
  const [, background, foreground = '', second] = symbol.split(':');
  const [colorKey = '', shapeKey = ''] = foreground.split('_');
  const color = COLORS[colorKey];
  const shape = SHAPES[shapeKey];
  if (color && shape && background === 'white') {
    return {
      label: `${color.name}${shape.ending} ${shape.name}`,
      color: color.hex,
      svg: `<path d="${shape.path}" fill="${color.hex}" fill-rule="evenodd"/>`,
    };
  }
  // A rectangle with a white band across: a link to the main route, or a variant of it
  const outer = COLORS[background ?? ''];
  if (outer && foreground === 'white_stripe') {
    return {
      label: `${outer.name}-weiß-${outer.name.toLowerCase()}es Rechteck`,
      color: outer.hex,
      svg: `<path d="M3 7h6v10H3zM15 7h6v10h-6z" fill="${outer.hex}"/>`,
    };
  }
  if (foreground === 'yellow_upper' && second === 'red_lower') {
    return {
      label: 'Gelb-roter Balken',
      color: COLORS.yellow!.hex,
      svg: `<path d="M3 7h18v5H3z" fill="${COLORS.yellow!.hex}"/><path d="M3 12h18v5H3z" fill="${COLORS.red!.hex}"/>`,
    };
  }
  return undefined;
}

/** White plates with the signs side by side, as they hang on the trees. */
export function markSvg(symbols: string[], height = 24): string {
  const signs = symbols.flatMap((symbol) => parseMark(symbol)?.svg ?? []);
  const plates = signs.map(
    (svg, i) =>
      `<g transform="translate(${i * 27} 0)"><rect x=".5" y=".5" width="23" height="23" rx="4" fill="#fff" stroke="#8a93a0"/>` +
      `<g transform="translate(2.400 2.400) scale(.8)">${svg}</g></g>`,
  );
  const width = signs.length * 27 - 3;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 24" ` +
    `width="${(width * height) / 24}" height="${height}" aria-hidden="true">${plates.join('')}</svg>`
  );
}
