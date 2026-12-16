import { describe, expect, it } from "vitest";
import { detailSummary, percentile } from "./analyticsDetails";
import { coverageMatrix } from "./coverageMatrix";
const period = "2024-02-16",
  today = "2024-03-01";
describe("analytics details", () => {
  it("separates known overdue tasks from unknown statuses and invalid dates", () => {
    const result = detailSummary(
      "action-progress",
      [
        { Status: "pending", Due: "2024-02-29" },
        { Status: null, Due: "2024-02-29" },
        { Status: "done", Due: "2024-02-28" },
        { Status: "open", Due: "2024-02-31" },
      ],
      period,
      today,
    );
    expect(result.rows.map((r) => r["Action status"])).toEqual([
      "Overdue",
      "Unknown status",
      "Completed",
      "Open",
    ]);
    expect(result.rows[3]["Deadline quality"]).toBe("Unrecognized date");
  });
  it("uses faculty-days as the denominator across different workloads", () => {
    const data = [
      {
        "Employee ID": "p1",
        Cutoff: period,
        "Recorded days": 1,
        "Affected days": 1,
      },
      {
        "Employee ID": "p2",
        Cutoff: period,
        "Recorded days": 9,
        "Affected days": 0,
      },
      {
        "Employee ID": "p1",
        Cutoff: "2024-02-01",
        "Recorded days": 2,
        "Affected days": 2,
      },
    ];
    const result = detailSummary("recurring-attendance", data, period, today);
    expect(result.points.find((p) => p.label === period)?.value).toBe(10);
    expect(result.metrics[2][1]).toBe(1);
    expect(
      coverageMatrix("recurring-attendance", data, period)?.headers,
    ).toHaveLength(6);
  });
  it("counts only approvals with complete history for first-pass percentage", () => {
    const result = detailSummary(
      "review-history",
      [
        { "Document ID": "1", Document: "AR", "Approval path": "First pass" },
        {
          "Document ID": "2",
          Document: "DTR",
          "Approval path": "After return",
        },
        { "Document ID": "3", Document: "AR", "Approval path": null },
        {
          "Document ID": "2",
          Document: "DTR",
          Event: "Returned",
          "Correction days": 0,
          "Return reason": "Dates",
        },
      ],
      period,
      today,
    );
    expect(result.metrics.map((m) => m[1])).toEqual(["50%", 2, "0 d"]);
    expect(result.points).toEqual([{ label: "Dates", value: 1 }]);
  });
  it("calculates review percentiles including same-day decisions", () => {
    expect(percentile([0, 10], 0.9)).toBe(9);
    expect(percentile([], 0.9)).toBeNull();
  });
  it("keeps outstanding filings in the on-time denominator", () => {
    expect(
      detailSummary(
        "submission-timeliness",
        [{ Timing: "On time" }, { Timing: "Outstanding" }],
        period,
        today,
      ).metrics.map((m) => m[1]),
    ).toEqual(["50%", "—", 1]);
  });
});
