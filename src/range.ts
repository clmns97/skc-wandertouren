import { el } from './dom';
import type { Range } from './filters';
import { formatNumber } from './format';

/** One track with two handles, built from two overlaid range inputs. */
export function rangeFilter(
  label: string,
  unit: string,
  bounds: Range,
  step: number,
  onChange: (range: Range) => void,
): HTMLElement {
  const slider = (name: string, value: number) => {
    const input = el('input', { type: 'range', ariaLabel: `${label}: ${name} (${unit})` });
    input.min = String(bounds[0]);
    input.max = String(bounds[1]);
    input.step = String(step);
    input.value = String(value);
    return input;
  };
  const min = slider('Minimum', bounds[0]);
  const max = slider('Maximum', bounds[1]);
  const legend = el('legend');
  const track = el('div', { className: 'range' }, min, max);
  const position = (input: HTMLInputElement) =>
    (input.valueAsNumber - bounds[0]) / (bounds[1] - bounds[0]);

  const update = () => {
    legend.textContent = `${label}: ${formatNumber(min.valueAsNumber)} – ${formatNumber(max.valueAsNumber)} ${unit}`;
    track.style.setProperty('--from', String(position(min)));
    track.style.setProperty('--to', String(position(max)));
    // Where the handles meet, the one that still has room to move must be on top
    min.style.zIndex = position(min) > 0.5 ? '2' : '';
  };

  const handle = () => {
    update();
    onChange([min.valueAsNumber, max.valueAsNumber]);
  };
  // The handles stop at each other instead of crossing
  min.addEventListener('input', () => {
    if (min.valueAsNumber > max.valueAsNumber) min.value = max.value;
    handle();
  });
  max.addEventListener('input', () => {
    if (max.valueAsNumber < min.valueAsNumber) max.value = min.value;
    handle();
  });

  update();
  return el('fieldset', {}, legend, track);
}
