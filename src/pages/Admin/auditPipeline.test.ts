import { describe, expect, it } from "vitest";
import {
  buildStageChartData,
  DEFAULT_APPROVAL_STAGES,
  resolveCurrentApprovalFlow,
  type PipelineLog,
  type PipelineStage,
} from "./auditPipeline";

describe("auditPipeline", () => {
  it("excludes soft-deleted and inactive stages when resolving current approval flow", () => {
    const flowStages: PipelineStage[] = [
      { id: "1", stage_key: "AR-AP-STG-1", label: "Checker", stage_order: 1, document_type: "AR", is_active: true },
      { id: "2", stage_key: "AR-AP-STG-2", label: "Old Stage", stage_order: 2, document_type: "AR", is_active: true, deleted_at: "2026-01-01" },
      { id: "3", stage_key: "AR-AP-STG-3", label: "Inactive Stage", stage_order: 3, document_type: "AR", is_active: false },
      { id: "4", stage_key: "AR-AP-STG-4", label: "Dean", stage_order: 2, document_type: "AR", is_active: true },
    ];

    const resolved = resolveCurrentApprovalFlow(flowStages, []);
    expect(resolved.map((s) => s.label)).toEqual(["Checker", "Dean"]);
  });

  it("falls back to audit stages and then default stages", () => {
    const auditStages: PipelineStage[] = [
      { id: "1", stage_key: "AR-AP-STG-1", label: "Custom First", stage_order: 1, is_active: true },
    ];

    expect(resolveCurrentApprovalFlow([], auditStages).map((s) => s.label)).toEqual(["Custom First"]);
    expect(resolveCurrentApprovalFlow([], [])).toEqual(DEFAULT_APPROVAL_STAGES);
  });

  it("updates pipeline chart data dynamically for custom AR and DTR stages and counts DTR by stage", () => {
    const stages: PipelineStage[] = [
      { id: "1", stage_key: "AR-AP-STG-1", label: "Checker", stage_order: 1, document_type: "AR", is_active: true },
      { id: "2", stage_key: "AR-AP-STG-CUSTOM", label: "Dean", stage_order: 2, document_type: "AR", is_active: true },
      { id: "3", stage_key: "AR-AP-STG-3", label: "HR", stage_order: 3, document_type: "AR", is_active: true },
      { id: "4", stage_key: "DTR-AP-STG-1", label: "Checker", stage_order: 1, document_type: "DTR", is_active: true },
      { id: "5", stage_key: "DTR-AP-STG-3", label: "HR", stage_order: 2, document_type: "DTR", is_active: true },
    ];

    const logs: PipelineLog[] = [
      { type: "AR", stage: "Dean", stage_key: "AR-AP-STG-CUSTOM" },
      { type: "AR", stage: "Dean", stage_key: "AR-AP-STG-CUSTOM" },
      { type: "DTR", stage: "Checker", stage_key: "DTR-AP-STG-1" },
      { type: "DTR", stage: "HR", stage_key: "DTR-AP-STG-3" },
    ];

    const allData = buildStageChartData(stages, logs, "All");
    expect(allData).toEqual([
      { name: "Checker", code: "Stage 1", ar: 0, dtr: 1, order: 1 },
      { name: "Dean", code: "Stage 2", ar: 2, dtr: 0, order: 2 },
      { name: "HR", code: "AR S3 · DTR S2", ar: 0, dtr: 1, order: 2 },
    ]);

    const arOnly = buildStageChartData(stages, logs, "AR");
    expect(arOnly).toEqual([
      { name: "Checker", code: "Stage 1", ar: 0, dtr: 0, order: 1 },
      { name: "Dean", code: "Stage 2", ar: 2, dtr: 0, order: 2 },
      { name: "HR", code: "Stage 3", ar: 0, dtr: 0, order: 3 },
    ]);

    const dtrOnly = buildStageChartData(stages, logs, "DTR");
    expect(dtrOnly).toEqual([
      { name: "Checker", code: "Stage 1", ar: 0, dtr: 1, order: 1 },
      { name: "HR", code: "Stage 2", ar: 0, dtr: 1, order: 2 },
    ]);
  });
});
