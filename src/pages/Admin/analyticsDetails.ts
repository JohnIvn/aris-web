import {
  planningNotes,
  planningSummary,
  type PlanningView,
} from "./planningAnalytics";
import type { Row } from "./reportAnalytics";

export const detailViews = {
  "cutoff-completion": [
    ["completion-history", "Six-cutoff trend"],
    ["payroll-handoff", "Payroll handoff"],
  ],
  "teaching-coverage": [
    ["faculty-load", "Faculty teaching load"],
    ["scheduled-classes", "Scheduled classes"],
    ["activity-mix", "Faculty activity mix"],
    ["section-demand", "Section demand"],
  ],
  "attendance-exceptions": [
    ["recurring-attendance", "Recurring exceptions"],
    ["absence-coverage", "Absence and coverage"],
  ],
  "meeting-coverage": [
    ["meeting-documentation", "Documentation"],
    ["meeting-conflicts", "Class conflicts"],
  ],
  "approval-turnaround": [
    ["weekly-throughput", "Weekly throughput"],
    ["review-performance", "Queue and turnaround"],
    ["review-history", "Returns and resubmissions"],
  ],
  "meeting-actions": [["action-progress", "Action status"]],
  "faculty-timeline": [["reconciliation", "AR–DTR reconciliation"]],
  "submission-timeliness": [["submission-timeliness", "Filing timeliness"]],
} as const;
export type DetailView =
  (typeof detailViews)[keyof typeof detailViews][number][0];

export const reportNotes: Record<DetailView, string> = {
  ...planningNotes,
  "completion-history":
    "Six cutoff cohorts. The roster basis identifies periods with a confirmed filing roster.",
  "payroll-handoff":
    "Receipt is recorded when an admin acknowledges that payroll received the approved AR. Earlier handoffs may be unrecorded.",
  "scheduled-classes":
    "Based on current teaching allocations through today. Unmatched dates can include holidays, suspensions, or rescheduled classes.",
  "recurring-attendance":
    "Affected days per 100 recorded faculty-days. A faculty member counts once per day even with multiple exceptions.",
  "meeting-documentation":
    "Completed and summarized meetings are checked for a course, positive duration, and written overview.",
  "review-performance":
    "Queue age is measured today. Turnaround uses calendar days for decisions with recorded timestamps.",
  "review-history":
    "First-pass rates use approved documents tracked from filing. Return reasons use recorded reviewer remarks.",
  "action-progress":
    "Overdue requires a recorded open status and a past deadline. Unspecified statuses and missing deadlines stay visible.",
  reconciliation:
    "Compares dated AR class times with DTR intervals or paired punches. A daily punch summary alone cannot establish continuous duty.",
  "submission-timeliness":
    "First filing dates are compared with the official cutoff deadline for each expected faculty member.",
};

const fmt = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 1 });
const ratio = (n: number, d: number) =>
  d ? fmt.format((100 * n) / d) + "%" : "—";
const numeric = (rows: Row[], field: string) =>
  rows
    .flatMap((r) =>
      r[field] == null || r[field] === "" ? [] : [Number(r[field])],
    )
    .filter(Number.isFinite);
export function percentile(values: number[], fraction: number) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const at = (sorted.length - 1) * fraction;
  return (
    sorted[Math.floor(at)] +
    (sorted[Math.ceil(at)] - sorted[Math.floor(at)]) * (at % 1)
  );
}
export function detailSummary(
  view: DetailView,
  input: Row[],
  period: string,
  today: string,
) {
  if (Object.prototype.hasOwnProperty.call(planningNotes, view))
    return planningSummary(view as PlanningView, input);
  let rows = input;
  let metrics: [string, string | number][] = [];
  let field = "";
  let axis = "Records";
  const frequencies = new Map<string, number>();
  const count = (col: string, val: string) =>
    rows.filter((r) => r[col] === val).length;
  const duration = (v: number | null) =>
    v == null ? "—" : fmt.format(v) + " d";
  const add = (name: string, value = 1) =>
    frequencies.set(name, (frequencies.get(name) ?? 0) + value);
  switch (view) {
    case "completion-history": {
      field = "Cutoff";
      axis = "Both filed (%)";
      const current = rows.filter((r) => r.Cutoff === period);
      metrics = [
        [
          "Both filed this cutoff",
          ratio(
            current.filter((r) => r.Completion === "Both submitted").length,
            current.length,
          ),
        ],
        [
          "Missing AR",
          current.filter((r) =>
            ["DTR only", "Neither submitted"].includes(String(r.Completion)),
          ).length,
        ],
        [
          "Missing DTR",
          current.filter((r) =>
            ["AR only", "Neither submitted"].includes(String(r.Completion)),
          ).length,
        ],
      ];
      for (const cutoff of new Set(rows.map((r) => String(r.Cutoff)).sort())) {
        const cohort = rows.filter((r) => r.Cutoff === cutoff);
        add(
          cutoff,
          (100 *
            cohort.filter((r) => r.Completion === "Both submitted").length) /
            cohort.length,
        );
      }
      break;
    }
    case "recurring-attendance": {
      field = "Cutoff";
      axis = "Affected days per 100";
      const affected = new Map<string, number>();
      rows.forEach((r) => {
        if (Number(r["Affected days"]) > 0) {
          const id = String(r["Employee ID"]);
          affected.set(id, (affected.get(id) ?? 0) + 1);
        }
      });
      rows = rows.map((r) => ({
        ...r,
        "Cutoffs affected": affected.get(String(r["Employee ID"])) ?? 0,
      }));
      const current = rows.filter((r) => r.Cutoff === period);
      const sum = (rs: Row[], field: string) =>
        rs.reduce((n, r) => n + Number(r[field]), 0);
      metrics = [
        ["Affected days this cutoff", sum(current, "Affected days")],
        ["Recorded faculty-days", sum(current, "Recorded days")],
        [
          "Faculty affected in multiple cutoffs",
          [...affected.values()].filter((n) => n > 1).length,
        ],
      ];
      for (const cutoff of new Set(rows.map((r) => String(r.Cutoff)).sort())) {
        const subset = rows.filter((r) => r.Cutoff === cutoff);
        add(
          cutoff,
          (100 * sum(subset, "Affected days")) / sum(subset, "Recorded days"),
        );
      }
      break;
    }
    case "scheduled-classes":
      field = "Coverage";
      metrics = [
        ["Scheduled sessions", rows.length],
        ["Documented", count(field, "Documented")],
        ["Coverage", ratio(count(field, "Documented"), rows.length)],
      ];
      break;
    case "reconciliation":
      field = "Reconciliation";
      metrics = [
        ["Classes reconciled", rows.length],
        [
          "Partial or outside",
          count(field, "Partially covered") +
            count(field, "Outside recorded time"),
        ],
        ["Insufficient data", count(field, "Insufficient punch data")],
      ];
      break;
    case "payroll-handoff":
      field = "Handoff";
      metrics = [
        ["Approved ARs", rows.length],
        ["Awaiting recorded receipt", count(field, "Awaiting receipt")],
        [
          "Median handoff",
          duration(
            percentile(
              numeric(
                rows.filter((r) => r.Handoff === "Received"),
                "Days",
              ),
              0.5,
            ),
          ),
        ],
      ];
      break;
    case "meeting-documentation":
      field = "Documentation";
      rows = rows
        .filter((r) =>
          ["completed", "summarized"].includes(String(r.Status).toLowerCase()),
        )
        .map((r) => {
          const missing = [
            !String(r.Course ?? "").trim() && "Course",
            !(Number(r.Minutes) > 0) && "Duration",
            r.Summary !== "Recorded" && "Summary",
          ].filter(Boolean);
          return {
            ...r,
            Documentation: missing.length ? "Incomplete" : "Complete",
            "Missing fields": missing.join(", "),
          };
        });
      metrics = [
        ["Completed meetings", rows.length],
        ["Fully documented", ratio(count(field, "Complete"), rows.length)],
        ["Need documentation", count(field, "Incomplete")],
        ...["Course", "Duration", "Summary"].map((name): [string, number] => [
          "Missing " + name.toLowerCase(),
          rows.filter((r) =>
            String(r["Missing fields"]).split(", ").includes(name),
          ).length,
        ]),
      ];
      break;
    case "review-performance": {
      field = "Stage";
      const times = numeric(rows, "Days to review");
      metrics = [
        ["Decisions with dates", times.length],
        ["Median turnaround", duration(percentile(times, 0.5))],
        ["90th percentile", duration(percentile(times, 0.9))],
      ];
      const stages = new Map<string, number>();
      rows.forEach((r) => {
        if (r["Days pending"] != null) {
          const stage = String(r.Stage || "Unspecified");
          stages.set(
            stage,
            Math.max(stages.get(stage) ?? 0, Number(r["Days pending"])),
          );
        }
      });
      for (const [stage, age] of stages) add(stage, age);
      axis = "Oldest pending (days)";
      break;
    }
    case "review-history": {
      field = "Return reason";
      const completed = new Map(
        rows
          .filter((r) => r["Approval path"])
          .map((r) => [
            r["Document"] + " " + r["Document ID"],
            r["Approval path"],
          ]),
      );
      metrics = [
        [
          "First-pass approvals",
          ratio(
            [...completed.values()].filter((v) => v === "First pass").length,
            completed.size,
          ),
        ],
        ["Tracked approvals", completed.size],
        [
          "Median correction time",
          duration(percentile(numeric(rows, "Correction days"), 0.5)),
        ],
      ];
      rows = rows.map((r) =>
        r.Event === "Returned"
          ? {
              ...r,
              "Return reason": r["Return reason"] || "No reason recorded",
            }
          : r,
      );
      rows
        .filter((r) => r.Event === "Returned")
        .forEach((r) => add(String(r[field])));
      axis = "Returns";
      break;
    }
    case "action-progress": {
      field = "Action status";
      rows = rows.map((r) => {
        const status = String(r.Status ?? "")
          .trim()
          .toLowerCase();
        const due = String(r.Due ?? "").trim();
        const parsed =
          /^\d{4}-\d\d-\d\d$/.test(due) &&
          Number.isFinite(Date.parse(due)) &&
          new Date(due).toISOString().slice(0, 10) === due;
        let state = "Unknown status";
        if (["completed", "complete", "done", "closed"].includes(status))
          state = "Completed";
        if (
          [
            "open",
            "pending",
            "in progress",
            "in_progress",
            "assigned",
            "todo",
          ].includes(status)
        )
          state = parsed && due < today ? "Overdue" : "Open";
        return {
          ...r,
          "Action status": state,
          "Deadline quality": !due
            ? "Undated"
            : parsed
              ? "Dated"
              : "Unrecognized date",
        };
      });
      metrics = [
        ["Open", count(field, "Open")],
        ["Overdue", count(field, "Overdue")],
        ["Completed", count(field, "Completed")],
        ["Unknown status", count(field, "Unknown status")],
        ["Undated", count("Deadline quality", "Undated")],
      ];
      break;
    }
    case "submission-timeliness": {
      field = "Timing";
      metrics = [
        ["On-time filing rate", ratio(count(field, "On time"), rows.length)],
        [
          "Median days late",
          duration(
            percentile(
              numeric(
                rows.filter((r) => r.Timing === "Late"),
                "Days late",
              ),
              0.5,
            ),
          ),
        ],
        ["Outstanding documents", count(field, "Outstanding")],
      ];
      break;
    }
  }
  if (
    ![
      "review-history",
      "review-performance",
      "completion-history",
      "recurring-attendance",
    ].includes(view)
  )
    rows.forEach((r) => add(String(r[field] ?? "Unspecified")));
  return {
    rows,
    metrics,
    field,
    axis,
    points: [...frequencies].map(([label, value]) => ({ label, value })),
  };
}
