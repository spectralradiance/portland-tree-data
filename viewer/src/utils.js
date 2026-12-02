const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

export function formatValue(value, format) {
  if (value === null || value === undefined || value === '' || Number.isNaN(value)) return '—';
  switch (format) {
    case 'percent': return `${(value * 100).toFixed(1)}%`;
    case 'decimal1': return value.toFixed(1);
    case 'decimal2': return value.toFixed(2);
    case 'compact': return compact.format(value);
    case 'usd': return `$${compact.format(value)}`;
    default: return integer.format(value);
  }
}

export const formatInteger = value => formatValue(value, 'integer');

export function toNumber(value) {
  if (value === '' || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

// Quantile class breaks (upper bounds) over the non-null values.
export function quantileBreaks(values, classes) {
  const sorted = values.filter(value => value !== null).sort((a, b) => a - b);
  if (!sorted.length) return [];
  const breaks = [];
  for (let index = 1; index <= classes; index += 1) {
    const position = Math.min(sorted.length - 1, Math.ceil((index / classes) * sorted.length) - 1);
    breaks.push(sorted[position]);
  }
  return [...new Set(breaks)];
}

export function classIndex(value, breaks) {
  if (value === null) return -1;
  const index = breaks.findIndex(upper => value <= upper);
  return index === -1 ? breaks.length - 1 : index;
}

export function speciesLabel(species) {
  if (!species) return 'Unknown species';
  return species.common_name ? `${capitalize(species.common_name)}` : species.scientific_name;
}

export function capitalize(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}
