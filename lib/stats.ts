// Month maths in UTC on "YYYY-MM-DD" strings: local-time Date arithmetic shifts days in any zone but UTC
// (in Mexico City, new Date("2026-11-01") is still October 31).
const iso = (y: number, m: number) => new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);

// First day of this month, of the next one and of the previous one.
export function monthBounds(date: Date | string = new Date()) {
  const d = typeof date === "string" ? new Date(`${date.slice(0, 10)}T00:00:00Z`) : date;
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  return { start: iso(y, m), end: iso(y, m + 1), prev: iso(y, m - 1) };
}

export function monthRange(date: Date | string = new Date()) {
  const { start, end } = monthBounds(date);
  return { start, end };
}

export function lastMonthRange(date: Date | string = new Date()) {
  return monthRange(monthBounds(date).prev);
}

// Falls back to a plain number when the currency code is unknown, instead of throwing a RangeError mid-render.
export function fmt(n: number, currency = "USD") {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(n);
  } catch {
    return `${n.toFixed(2)} ${currency}`;
  }
}
