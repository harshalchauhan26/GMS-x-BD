const fmt = (n: number) => new Intl.NumberFormat('en-IN', { notation: n >= 1e5 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(n);

export const money = (n: number, symbol: string) => symbol + fmt(n);
export const shortDate = (iso: string) => {
  const d = new Date(iso);
  return isNaN(+d) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
export const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
export const isEmpty = (v: unknown) =>
  v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
