const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const oneDecimal = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** 15.72 → "15,72" */
export const formatNumber = (value: number) => number.format(value);

/** 7.5 → "7,5", always with one decimal so that a changing value does not jump */
export const formatDecimal = (value: number) => oneDecimal.format(value);

/** 270 → "4:30 h" */
export function formatDuration(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')} h`;
}
