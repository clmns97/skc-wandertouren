import { expect, it } from 'vitest';
import { parseMark } from './marks';

it('names the marks in German', () => {
  const label = (symbol: string) => parseMark(symbol)?.label;
  expect(label('blue:white:blue_dot')).toBe('Blauer Punkt');
  expect(label('red:white:red_triangle')).toBe('Rotes Dreieck');
  expect(label('green:white:green_diamond')).toBe('Grüne Raute');
  expect(label('red:red:white_stripe:red_frame')).toBe('Rot-weiß-rotes Rechteck');
  expect(label('orange::yellow_upper:red_lower:V:black')).toBe('Gelb-roter Balken');
  expect(label('black:white:hiker')).toBeUndefined();
});
