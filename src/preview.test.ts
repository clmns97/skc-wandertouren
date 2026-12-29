import { expect, it } from 'vitest';
import { PREVIEW_SIZE, previewView } from './preview';

it('fits the route into the preview with the same margin on both sides', () => {
  const { center, toPixel } = previewView([[[7, 48], [7.02, 48.1]]]);
  const [bottom, top] = [toPixel([7, 48]), toPixel([7.02, 48.1])];
  expect(top[1]).toBeCloseTo(12);
  expect(bottom[1]).toBeCloseTo(PREVIEW_SIZE - 12);
  expect(bottom[0] + top[0]).toBeCloseTo(PREVIEW_SIZE);
  expect(toPixel(center)).toEqual([expect.closeTo(PREVIEW_SIZE / 2), expect.closeTo(PREVIEW_SIZE / 2)]);
});
