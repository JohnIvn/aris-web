import { previousCutoff, type Row } from "./reportAnalytics";
import type { DetailView } from "./analyticsDetails";

export function coverageMatrix(view: DetailView, rows: Row[], period: string) {
  const headers: string[] = [];
  const items = new Map<
    string,
    { label: string; cells: Map<string, { found: number; total: number }> }
  >();
  if (view === "recurring-attendance") {
    let cutoff = period;
    for (let i = 0; i < 6; i++) {
      headers.unshift(cutoff);
      cutoff = previousCutoff(cutoff);
    }
  } else if (view !== "scheduled-classes") return null;
  for (const r of rows) {
    const attendance = view === "recurring-attendance";
    const key = attendance
      ? String(r["Employee ID"])
      : JSON.stringify([r["Employee ID"], r.Course, r.Class]);
    let column = String(r.Cutoff);
    if (!attendance) {
      const date = new Date(String(r.Date) + "T00:00:00Z");
      date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
      column = date.toISOString().slice(0, 10);
      if (!headers.includes(column)) headers.push(column);
    }
    const label = attendance
      ? `${r.Faculty} · ${r["Employee ID"]}`
      : `${r.Course} · ${r.Class} · ${r.Faculty}`;
    const item = items.get(key) ?? {
      label,
      cells: new Map<string, { found: number; total: number }>(),
    };
    const cell = item.cells.get(column) ?? { found: 0, total: 0 };
    cell.total += attendance ? Number(r["Recorded days"]) : 1;
    cell.found += attendance
      ? Number(r["Affected days"])
      : Number(r.Coverage === "Documented");
    item.cells.set(column, cell);
    items.set(key, item);
  }
  return {
    title:
      view === "scheduled-classes"
        ? "Documented / scheduled sessions by week"
        : "Affected / recorded days by cutoff",
    headers: headers.sort(),
    items: [...items.values()].sort((a, b) => a.label.localeCompare(b.label)),
  };
}
