export type Session = {
  instance: string;
  name: string;
  id: string;
  started: number;
  version: string;
  loader: string;
  durationMs: number | null;
  code: number | null;
};
export function duration(ms: number | null, locale: string) {
  if (ms == null) return "—";
  const f = (num: number, unit: string) =>
    new Intl.NumberFormat(locale, {
      style: "unit",
      unit,
      unitDisplay: "short",
    }).format(num);
  const minutes = Math.floor(ms / 60000);
  if (!minutes) return f(Math.floor(ms / 1000), "second");
  const h = Math.floor(minutes / 60);
  return [h ? f(h, "hour") : "", minutes % 60 ? f(minutes % 60, "minute") : ""]
    .filter(Boolean)
    .join(" ");
}
export function week(rows: Session[], now: Date) {
  // Split sessions crossing midnight. Use local calendar boundaries, including DST days.
  return Array.from({ length: 7 }, (_, i) => {
    const midnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 6 + i,
    );
    const from = midnight.getTime(),
      to = new Date(
        midnight.getFullYear(),
        midnight.getMonth(),
        midnight.getDate() + 1,
      ).getTime();
    const total = rows.reduce(
      (n, r) =>
        n +
        Math.max(
          0,
          Math.min(to, r.started + (r.durationMs || 0)) -
            Math.max(from, r.started),
        ),
      0,
    );
    return { midnight, total };
  });
}
