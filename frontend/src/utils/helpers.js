export const hc = (v) =>
  v >= 80 ? '#10b981' : v >= 60 ? '#f59e0b' : v >= 40 ? '#f97316' : '#ef4444';

export const hl = (v) =>
  v >= 80 ? 'Excellent' : v >= 60 ? 'Good' : v >= 40 ? 'Fair' : 'Critical';

export const fmtK = (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v);

export const riskColor = (r) =>
  r === 'Low'
    ? 'var(--green)'
    : r === 'Medium'
      ? 'var(--amber)'
      : r === 'High'
        ? '#f97316'
        : 'var(--rose)';
