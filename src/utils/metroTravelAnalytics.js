export const METRO_ANALYTICS_TIME_ZONE = 'Asia/Kolkata';

export function buildMetroAnalyticsQuery(filters = {}) {
  const params = new URLSearchParams();
  if (filters.fromDate) params.set('fromDate', filters.fromDate);
  if (filters.toDate) params.set('toDate', filters.toDate);
  if (filters.route) {
    params.set('route', JSON.stringify([filters.route.origin, filters.route.destination]));
  }
  if (filters.page) params.set('page', String(filters.page));
  return params.toString();
}

export function getMetroAnalyticsTrendBars(rows = [], valueKey) {
  const values = rows.map(row => Math.max(0, Number(row[valueKey]) || 0));
  const maximum = Math.max(...values, 0);
  return rows.map((row, index) => ({
    ...row,
    value: values[index],
    heightPercent: maximum === 0 ? 0 : Math.round((values[index] / maximum) * 100)
  }));
}

export function getTodayInIndia(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: METRO_ANALYTICS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function triggerCsvDownload(blob, filename, environment = globalThis) {
  const url = environment.URL.createObjectURL(blob);
  const link = environment.document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  environment.URL.revokeObjectURL(url);
}
