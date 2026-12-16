import type { Row } from "./reportAnalytics";

export const planningNotes = {
  "faculty-load":
    "Assignments and weekly targets are for the academic term. Scheduled and AR-documented contact hours cover the same selected cutoff.",
  "meeting-conflicts":
    "Recorded meetings overlapping a scheduled class. Classify teaching meetings and link the class they delivered. Unclassified overlaps need review.",
  "weekly-throughput":
    "Weekly AR and DTR review traffic within the cutoff since event tracking began. Returns and approvals leave the queue. Resubmissions re-enter it.",
  "activity-mix":
    "Term-to-date reported hours through the selected cutoff. Dated AR teaching entries supply teaching hours. Import other reported activity by faculty, date, and category.",
  "absence-coverage":
    "Confirmed absence hours as a share of imported scheduled duty hours. Include attended days with zero absence. Rates describe the imported duty roster.",
  "section-demand":
    "Enrollment and waitlists by assigned course section for the selected cutoff. Fill rates use recorded enrollment and seat capacity.",
};
export type PlanningView = keyof typeof planningNotes;
export function planningSummary(view: PlanningView, rows: Row[]) {
  let metrics: [string, string | number][] = [];
  let field = "",
    axis = "";
  const values = new Map<string, number>();
  const sum = (list: Row[], key: string) =>
    list.reduce((n, r) => n + Number(r[key] ?? 0), 0);
  const fmt = (n: number) =>
    new Intl.NumberFormat("en-PH", { maximumFractionDigits: 1 }).format(n);
  const pct = (a: number, b: number) => (b ? fmt((100 * a) / b) + "%" : "—");
  const add = (key: string, n: number) =>
    values.set(key, (values.get(key) ?? 0) + n);
  switch (view) {
    case "faculty-load":
      field = "Faculty assignment";
      axis = "Weekly contact hours";
      rows = rows.map((r) => ({
        ...r,
        [field]: r.Faculty + " · " + r["Employee ID"],
      }));
      rows.forEach((r) => add(String(r[field]), Number(r["Weekly hours"])));
      metrics = [
        ["Weekly contact hours", fmt(sum(rows, "Weekly hours"))],
        ["Scheduled cutoff hours", fmt(sum(rows, "Scheduled cutoff hours"))],
        ["AR cutoff hours", fmt(sum(rows, "AR cutoff hours"))],
        [
          "Faculty above recorded target",
          rows.filter((r) => r.Load === "Above target").length,
        ],
      ];
      break;
    case "meeting-conflicts": {
      field = "Date";
      axis = "Overlapping faculty-minutes";
      const sets = new Map<string, Row[]>();
      rows.forEach((r) => {
        const key = JSON.stringify([r.Date, r["Employee ID"]]);
        const list = sets.get(key) ?? [];
        list.push(r);
        sets.set(key, list);
      });
      for (const list of sets.values()) {
        const seconds = (s: unknown) =>
          String(s)
            .split(":")
            .reduce((n, x) => n * 60 + Number(x), 0);
        let end = 0;
        for (const r of list.sort((a, b) =>
          String(a["Overlap start"]).localeCompare(String(b["Overlap start"])),
        )) {
          const start = seconds(r["Overlap start"]),
            stop = seconds(r["Overlap end"]);
          add(String(r.Date), Math.max(0, stop - Math.max(start, end)) / 60);
          end = Math.max(stop, end);
        }
      }
      metrics = [
        ["Meetings to review", new Set(rows.map((r) => r["Meeting ID"])).size],
        [
          "Overlapping faculty-minutes",
          fmt([...values.values()].reduce((a, b) => a + b, 0)),
        ],
        ["Affected faculty", new Set(rows.map((r) => r["Employee ID"])).size],
      ];
      break;
    }
    case "weekly-throughput": {
      field = "Week starting";
      axis = "Closing backlog";
      rows.forEach((r) => add(String(r[field]), Number(r["Closing backlog"])));
      const latest = [...values.keys()].sort().pop();
      metrics = [
        ["Entered review", sum(rows, "Entered")],
        ["Left review", sum(rows, "Exited")],
        ["Backlog at period end", latest ? values.get(latest)! : "—"],
      ];
      break;
    }
    case "activity-mix":
      field = "Activity";
      axis = "Reported hours";
      rows.forEach((r) => add(String(r.Activity), Number(r["Reported hours"])));
      metrics = [
        ["Term hours reported", fmt(sum(rows, "Reported hours"))],
        ["Reporting faculty", new Set(rows.map((r) => r["Employee ID"])).size],
        ["Activity categories", values.size],
      ];
      break;
    case "absence-coverage": {
      field = "Week starting";
      rows = rows.map((row) => {
        const monday = new Date(String(row.Date) + "T00:00:00Z");
        monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
        return { ...row, [field]: monday.toISOString().slice(0, 10) };
      });
      axis = "Confirmed absence (%)";
      const totals = new Map<string, { absent: number; scheduled: number }>();
      for (const r of rows) {
        const d = String(r[field]),
          v = totals.get(d) ?? { absent: 0, scheduled: 0 };
        v.absent += Number(r["Absent hours"]);
        v.scheduled += Number(r["Scheduled hours"]);
        totals.set(d, v);
      }
      for (const [day, v] of totals) add(day, (100 * v.absent) / v.scheduled);
      metrics = [
        ["Scheduled duty hours", fmt(sum(rows, "Scheduled hours"))],
        ["Confirmed absence hours", fmt(sum(rows, "Absent hours"))],
        [
          "Absence rate",
          pct(sum(rows, "Absent hours"), sum(rows, "Scheduled hours")),
        ],
      ];
      break;
    }
    case "section-demand": {
      field = "Course";
      axis = "Seat fill (%)";
      const reported = rows.filter((r) => r.Seats != null);
      for (const course of new Set(reported.map((r) => String(r.Course)))) {
        const courseRows = reported.filter((r) => r.Course === course);
        add(
          course,
          (100 * sum(courseRows, "Enrollment")) / sum(courseRows, "Seats"),
        );
      }
      metrics = [
        ["Seat fill", pct(sum(reported, "Enrollment"), sum(reported, "Seats"))],
        ["Waitlist entries", sum(reported, "Waitlist")],
        [
          "Open seats",
          reported.reduce(
            (n, r) => n + Math.max(0, Number(r.Seats) - Number(r.Enrollment)),
            0,
          ),
        ],
        ["Sections with snapshots", reported.length + " / " + rows.length],
      ];
      break;
    }
  }
  return {
    rows,
    metrics,
    field,
    axis,
    points: [...values].map(([label, value]) => ({ label, value })),
  };
}
