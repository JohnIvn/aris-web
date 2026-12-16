import { describe, expect, it } from "vitest";
import { analyze, previousCutoff } from "./reportAnalytics";

describe("cutoff analytics", () => {
  it("compares adjacent cutoffs across year and month boundaries", () => {
    expect(previousCutoff("2026-01-01")).toBe("2025-12-16");
    expect(previousCutoff("2024-02-16")).toBe("2024-02-01");
  });
  it("counts missing documents against the same faculty roster", () => {
    const values = ["Both submitted", "AR only", "Neither submitted", "DTR only"];
    const report = analyze("cutoff-completion", values.map(Completion => ({ Completion })));
    expect(report.metrics.map(m => m.value)).toEqual([25, 2, 2]);
    expect(analyze("cutoff-completion", []).metrics[0].value).toBeNull();
  });
  it("counts distinct faculty-days while preserving every supporting event", () => {
    const row = { Faculty: "Same name", Date: "2026-12-02" };
    const data = ["AR", "AR", "DTR"].map(Record => ({ ...row, Record, "Employee ID": "1" }));
    data.push({ ...row, Record: "AR", "Employee ID": "2" });
    const result = analyze("faculty-timeline", data);
    expect(result.metrics.map(m => m.value)).toEqual([2, 1, 0]);
    expect(result.groups.find(g => g.label === "AR + DTR")).toMatchObject({ value: 1, rows: data.slice(0, 3) });
  });
  it("uses only dated reviews for the median and includes zero-day reviews", () => {
    const report = analyze("approval-turnaround", [
      { Status: "approved", "Days to review": 0 }, { Status: "approved", "Days to review": 3 },
      { Status: "approved", "Days to review": null }, { Status: "pending", "Days pending": 8 },
    ]);
    expect(report.metrics.map(m => m.value)).toEqual([1, 8, 1.5]);
  });
  it("counts summarized meetings as completed and excludes unknown durations", () => {
    const report = analyze("meeting-coverage", [
      { Status: "summarized", Minutes: "90" }, { Status: "scheduled", Minutes: null },
    ]);
    expect(report.metrics.map(m => m.value)).toEqual([2, 50, 1.5]);
  });
  it("sums numeric report hours by course and retains entries with missing topics", () => {
    const report = analyze("teaching-coverage", [
      { Course: "CS", "Reported hours": "1.5", Topics: "Sorting" },
      { Course: "CS", "Reported hours": "2", Topics: " " },
    ]);
    expect(report.metrics.map(m => m.value)).toEqual([3.5, 1, 1]);
    expect(report.groups[0].value).toBe(3.5);
  });
  it("flags action items without owners or deadlines", () => {
    const report = analyze("meeting-actions", [{ Owner: null, Due: "" }, { Owner: "Chair", Due: "Friday" }]);
    expect(report.metrics.map(m => m.value)).toEqual([2, 1, 1]);
    expect(report.groups.find(g => g.label === "Unassigned")?.rows).toHaveLength(1);
  });
  it("counts overlapping exception types independently", () => {
    const result = analyze("attendance-exceptions", [{ Exception: "Missing time out, Overlapping entry", "Employee ID": "17" }]);
    expect(result.metrics.map(m => m.value)).toEqual([1, 0, 1]);
    expect(result.groups.map(g => g.value)).toEqual([1, 1]);
  });
});
