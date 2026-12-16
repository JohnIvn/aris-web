import type { analyticsReports } from "@/config/navigation";

export type ReportSlug = (typeof analyticsReports)[number][0];
export type Row = Record<string, string | number | null>;
export type Report = { columns: string[]; rows: Row[] };
type Metric = { label: string; value: number | null; unit?: string; detail: string };
type Group = { label: string; value: number; rows: Row[] };

export function previousCutoff(period: string) {
  const date = new Date(period + "T00:00:00Z");
  if (date.getUTCDate() === 16) date.setUTCDate(1);
  else date.setUTCMonth(date.getUTCMonth() - 1, 16);
  return date.toISOString().slice(0, 10);
}

export function analyze(slug: ReportSlug, rows: Row[]) {
  const metrics: Metric[] = [];
  const groups = new Map<string, Group>();
  let title = "";
  let unit = "records";
  const add = (label: string, value: number | null, detail: string, unit?: string) =>
    metrics.push({ label, value, detail, unit });
  function group(label: string, row: Row, weight = 1) {
    const entry = groups.get(label) ?? { label, value: 0, rows: [] };
    entry.value += weight;
    entry.rows.push(row);
    groups.set(label, entry);
  }
  const numbers = (key: string) => rows.flatMap(row => {
    const value = row[key];
    return value != null && value !== "" && Number.isFinite(Number(value)) ? [Number(value)] : [];
  });
  const distinct = (key: string) => new Set(rows.map(row => row[key]).filter(Boolean)).size;
  const rate = (n: number) => rows.length ? 100 * n / rows.length : null;

  switch (slug) {
    case "cutoff-completion": {
      const count = (status: string) => rows.filter(row => row.Completion === status).length;
      const both = count("Both submitted");
      add("Both reports filed", rate(both), `${both} of ${rows.length} faculty on the roster`, "%");
      add("Missing AR", count("DTR only") + count("Neither submitted"), "Faculty with no AR submission");
      add("Missing DTR", count("AR only") + count("Neither submitted"), "Faculty with no DTR submission");
      title = "Faculty by submission combination";
      unit = "faculty";
      rows.forEach(row => group(String(row.Completion), row));
      break;
    }
    case "teaching-coverage": {
      const hours = numbers("Reported hours");
      add("Teaching hours reported", hours.length ? hours.reduce((a, b) => a + b, 0) : null, `${hours.length} entries with recorded hours`, " h");
      add("Courses documented", distinct("Course"), `Across ${distinct("Employee ID")} reporting faculty`);
      add("Entries missing topics", rows.filter(r => !String(r.Topics ?? "").trim()).length, `Of ${rows.length} teaching entries`);
      title = "Reported teaching hours by course";
      unit = "hours";
      rows.forEach(row => group(String(row.Course || "Unspecified course"), row, Number(row["Reported hours"]) || 0));
      break;
    }
    case "attendance-exceptions": {
      const issues = (row: Row) => String(row.Exception).split(", ");
      const count = (issue: string) => rows.filter(row => issues(row).includes(issue)).length;
      add("Faculty affected", distinct("Employee ID"), `${rows.length} flagged DTR entries`);
      add("Missing time in", count("Missing time in"), "Flagged entries missing a start time");
      add("Missing time out", count("Missing time out"), "Flagged entries missing an end time");
      title = "Attendance issues by type";
      unit = "issues";
      rows.forEach(row => issues(row).forEach(issue => group(issue, row)));
      break;
    }
    case "meeting-coverage": {
      const completed = rows.filter(r => ["completed", "summarized"].includes(String(r.Status).toLowerCase())).length;
      const minutes = numbers("Minutes");
      add("Recorded meetings", rows.length, `Across ${distinct("Course")} named courses`);
      add("Completion rate", rate(completed), `${completed} completed or summarized out of ${rows.length}`, "%");
      add("Recorded duration", minutes.length ? minutes.reduce((a, b) => a + b, 0) / 60 : null, `${minutes.length} meetings with duration`, " h");
      title = "Meeting records by course";
      unit = "meetings";
      rows.forEach(row => group(String(row.Course || "Unspecified course"), row));
      break;
    }
    case "approval-turnaround": {
      const pending = rows.filter(r => String(r.Status).toLowerCase() === "pending");
      const ages = numbers("Days pending");
      const times = numbers("Days to review").sort((a, b) => a - b);
      const mid = Math.floor(times.length / 2);
      add("Awaiting review", pending.length, `Of ${rows.length} submitted documents`);
      add("Oldest pending", ages.length ? ages.reduce((a, b) => Math.max(a,b)) : null, "Calendar days since submission", " d");
      add("Median review time", times.length ? (times[mid] + times[Math.floor((times.length - 1) / 2)]) / 2 : null, `${times.length} decisions with a review date`, " d");
      title = "Pending documents by review stage";
      unit = "pending";
      pending.forEach(row => group(`${row.Document} · ${row.Stage || "Unspecified stage"}`, row));
      break;
    }
    case "meeting-actions": {
      const missing = (key: string) => rows.filter(row => !String(row[key] ?? "").trim()).length;
      add("Recorded actions", rows.length, `${distinct("Owner")} named owners`);
      add("Unassigned actions", missing("Owner"), "Action items missing an owner");
      add("Missing due date", missing("Due"), "Action items without a recorded deadline");
      title = "Action items by owner";
      unit = "actions";
      rows.forEach(row => group(String(row.Owner || "Unassigned"), row));
      break;
    }
    case "faculty-timeline": {
      const days = new Map<string, Row[]>();
      for (const row of rows) {
        if (!row["Employee ID"]) continue;
        const key = JSON.stringify([row["Employee ID"], row.Date]);
        const day = days.get(key) ?? [];
        day.push(row);
        days.set(key, day);
      }
      let arOnly = 0;
      let dtrOnly = 0;
      for (const day of days.values()) {
        const sources = new Set(day.map(row => row.Record));
        if (sources.has("AR") && !sources.has("DTR")) arOnly++;
        if (sources.has("DTR") && !sources.has("AR")) dtrOnly++;
        const label = ["AR", "DTR", "Meeting"].filter(source => sources.has(source)).join(" + ");
        day.forEach((row, index) => group(label, row, index === 0 ? 1 : 0));
      }
      add("Documented faculty-days", days.size, "Distinct faculty and date pairs");
      add("AR day without DTR", arOnly, "Dated teaching entry with no same-day DTR");
      add("DTR day without AR", dtrOnly, "Recorded duty day with no same-day AR entry");
      title = "Record combinations per faculty-day";
      unit = "faculty-days";
      break;
    }
  }
  return { metrics, title, unit, groups: [...groups.values()].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)) };
}
