import { expect, it } from 'vitest';
import { PREVIEW_PADDING, PREVIEW_SIZE, previewProjection } from './preview';

it('fits the route into the preview with the same margin on both sides', () => {
  const toPixel = previewProjection([[[7, 48], [7.02, 48.1]]]);
  const [bottom, top] = [toPixel([7, 48]), toPixel([7.02, 48.1])];
  expect(top[1]).toBeCloseTo(PREVIEW_PADDING);
  expect(bottom[1]).toBeCloseTo(PREVIEW_SIZE - PREVIEW_PADDING);
  expect(bottom[0] + top[0]).toBeCloseTo(PREVIEW_SIZE);
});
